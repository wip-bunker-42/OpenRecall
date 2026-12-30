use super::library::id;
use crate::{
    App, AppError, AppResult,
    contracts::review::{DeleteReviewCardInput, ReviewView},
    domain::{
        card::CardDetail,
        review::{ActionRecord, ReviewLog},
        session::Session,
        spelling::{SourceSnapshot, SpellingWord, WordOrigin},
    },
    scheduling::forms::FormBag,
    spelling::storage,
};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

// Keep only the affected rows. The ordinary delete path owns cascades,
// exclusions, source retention and lifetime statistics.
#[derive(Serialize, Deserialize)]
struct Deletion {
    request: DeleteReviewCardInput,
    card: CardDetail,
    reviews: Vec<ReviewLog>,
    history: Vec<Session>,
    word: Option<SpellingWord>,
    origins: Vec<WordOrigin>,
    snapshots: Vec<SourceSnapshot>,
}

#[derive(Serialize, Deserialize)]
struct Step {
    before: Session,
    confirmation: Option<String>,
    deleted: Option<Deletion>,
}

impl App {
    pub(super) fn clear_review_steps(&self, session: &str) -> AppResult<()> {
        self.store
            .conn
            .execute("DELETE FROM review_steps WHERE session_id=?1", [session])?;
        Ok(())
    }

    pub(super) fn has_review_step(&self, session: &str) -> AppResult<bool> {
        Ok(self.store.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM review_steps WHERE session_id=?1)",
            [session],
            |r| r.get(0),
        )?)
    }

    // A view change can be undone before undoing the preceding grade or deletion.
    pub(super) fn remember_step(
        &self,
        session: &Session,
        confirmation: Option<&str>,
    ) -> AppResult<()> {
        self.save_step(Step {
            before: session.clone(),
            confirmation: confirmation.map(str::to_owned),
            deleted: None,
        })
    }

    fn save_step(&self, step: Step) -> AppResult<()> {
        let action = step.deleted.as_ref().map(|d| &d.request.action_id);
        self.store.conn.execute(
            "INSERT INTO review_steps(session_id,deletion,action_id,payload) VALUES(?1,?2,?3,?4)
             ON CONFLICT(session_id,deletion) DO UPDATE SET payload=excluded.payload,action_id=excluded.action_id,reservation=NULL",
            params![step.before.id,step.deleted.is_some(),action,serde_json::to_string(&step)?])?;
        Ok(())
    }

    pub(super) fn remember_reservation(
        &self,
        session: &str,
        card: &str,
        bag: &FormBag,
    ) -> AppResult<()> {
        self.store.conn.execute(
            "UPDATE review_steps SET reservation=?2 WHERE session_id=?1 AND reservation IS NULL
             AND deletion=(SELECT min(deletion) FROM review_steps WHERE session_id=?1)",
            params![session, serde_json::to_string(&(card, bag))?],
        )?;
        Ok(())
    }

    pub(crate) fn delete_review_card(
        &mut self,
        input: DeleteReviewCardInput,
    ) -> AppResult<ReviewView> {
        if uuid::Uuid::parse_str(&input.action_id).is_err() {
            return Err(AppError::field("actionId", "invalidId"));
        }
        let db = &self.store.conn;
        let prior: Option<String> = db
            .query_row(
                "SELECT payload FROM review_steps WHERE action_id=?1",
                [&input.action_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(prior) = prior {
            let previous: Step = serde_json::from_str(&prior)?;
            if !previous.deleted.is_some_and(|d| d.request == input) {
                return Err(AppError::new("actionConflict"));
            }
            return self.read_session(input.session_id);
        }
        let mut session: Session = self.store.get("sessions", &input.session_id)?;
        if session.status != "active" {
            return Err(AppError::new("sessionFinished"));
        }
        let (display, card_id, revision) = if let Some(f) = &session.choice_feedback {
            (&f.id, &f.card_id, &f.card_revision)
        } else if let Some(p) = &session.current {
            (&p.id, &p.card_id, &p.card_revision)
        } else {
            return Err(AppError::new("noQuestion"));
        };
        if display != &input.display_id {
            return Err(AppError::new("invalidPresentation"));
        }
        let card: CardDetail = self.store.get("cards", card_id)?;
        if card.deck_id != session.deck_id
            || &card.revision != revision
            || card.revision != input.expected_card_revision
        {
            return Err(AppError::new("conflict"));
        }
        let deleted = self.capture_deletion(input, card)?;
        self.checkpoint(&mut session);
        session.undo_id = None;
        self.delete_card(deleted.card.id.clone(), deleted.card.revision.clone())?;
        let mut after: Session = self.store.get("sessions", &session.id)?;
        after.active_ms = session.active_ms;
        after.clock_checkpoint = session.clock_checkpoint;
        after.runtime_id = session.runtime_id.clone();
        after.keep_empty_filter = false;
        after.last_review = None;
        self.save_step(Step {
            before: session,
            confirmation: None,
            deleted: Some(deleted),
        })?;
        self.session_view(&mut after)
    }

    fn capture_deletion(
        &self,
        request: DeleteReviewCardInput,
        card: CardDetail,
    ) -> AppResult<Deletion> {
        let db = &self.store.conn;
        let reviews = db
            .prepare("SELECT payload FROM reviews WHERE card_id=?1 ORDER BY rowid")?
            .query_map([&card.id], |r| r.get::<_, String>(0))?
            .map(|row| Ok(serde_json::from_str(&row?)?))
            .collect::<AppResult<_>>()?;
        let history = self
            .store
            .all::<Session>("sessions")?
            .into_iter()
            .filter(|s| {
                s.deck_id == card.deck_id
                    && s.id != request.session_id
                    && (s.unique_card_ids.contains(&card.id)
                        || s.current
                            .iter()
                            .chain(&s.parked)
                            .any(|p| p.card_id == card.id))
            })
            .collect();
        let word = db
            .query_row(
                "SELECT canonical,display FROM spelling_words WHERE card_id=?1",
                [&card.id],
                |row| {
                    Ok(SpellingWord {
                        card_id: card.id.clone(),
                        deck_id: card.deck_id.clone(),
                        canonical: row.get(0)?,
                        display: row.get(1)?,
                    })
                },
            )
            .optional()?;
        let origins = db
            .prepare(
                "SELECT source_card_id,source_form_id,snapshot_id,first_seen_at
                 FROM spelling_origins WHERE spelling_card_id=?1 ORDER BY rowid",
            )?
            .query_map([&card.id], |r| {
                Ok(WordOrigin {
                    spelling_card_id: card.id.clone(),
                    source_card_id: r.get(0)?,
                    source_form_id: r.get(1)?,
                    snapshot_id: r.get(2)?,
                    first_seen_at: r.get(3)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        let snapshots = db
            .prepare(
                "SELECT payload FROM spelling_snapshots WHERE id IN
            (SELECT snapshot_id FROM spelling_origins WHERE spelling_card_id=?1)",
            )?
            .query_map([&card.id], |r| r.get::<_, String>(0))?
            .map(|row| Ok(serde_json::from_str(&row?)?))
            .collect::<AppResult<_>>()?;
        Ok(Deletion {
            request,
            card,
            reviews,
            history,
            word,
            origins,
            snapshots,
        })
    }

    fn restore_deletion(&self, mut deleted: Deletion, session: &mut Session) -> AppResult<()> {
        let db = &self.store.conn;
        let card = &mut deleted.card;
        card.revision = id();
        self.save_card(card)?;
        if let Some(p) = &mut session.current {
            p.card_revision = card.revision.clone();
        }
        if let Some(f) = &mut session.choice_feedback {
            f.card_revision = card.revision.clone();
        }
        if let Some(word) = deleted.word {
            db.execute(
                "DELETE FROM spelling_exclusions WHERE deck_id=?1 AND canonical=?2",
                params![word.deck_id, word.canonical],
            )?;
            storage::save_word(db, &word)?;
            for snapshot in deleted.snapshots {
                if storage::snapshot_by_hash(db, &word.deck_id, &snapshot.content_sha256)?.is_none()
                {
                    storage::save_snapshot(db, &snapshot)?;
                }
            }
            for origin in deleted.origins {
                storage::save_origin(db, &origin)?;
            }
            let mut config = self.get_spelling_config(&word.deck_id)?;
            config.revision = id();
            storage::save_config(db, &config)?;
        }
        for log in deleted.reviews {
            let at = chrono::DateTime::parse_from_rfc3339(&log.reviewed_at)
                .map_err(|_| AppError::new("invalidHistory"))?
                .timestamp_millis();
            db.execute(
                "INSERT INTO reviews(id,card_id,deck_id,session_id,at_ms,model_revision,payload)
                VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![
                    log.id,
                    log.card_id,
                    log.deck_id,
                    log.session_id,
                    at,
                    log.model_revision,
                    serde_json::to_string(&log)?
                ],
            )?;
        }
        for mut old in deleted.history {
            old.undo_id = None;
            self.save_session(&old)?;
        }
        self.touch_deck(&card.deck_id)
    }

    pub(super) fn undo_step(&mut self, current: &Session) -> AppResult<Option<ReviewView>> {
        let saved: Option<(String, Option<String>)> = self
            .store
            .conn
            .query_row(
                "SELECT payload,reservation FROM review_steps
                 WHERE session_id=?1 ORDER BY deletion LIMIT 1",
                [&current.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((payload, reservation)) = saved else {
            return Ok(None);
        };
        let step: Step = serde_json::from_str(&payload)?;
        self.store.conn.execute(
            "DELETE FROM review_steps WHERE session_id=?1 AND deletion=?2",
            params![current.id, step.deleted.is_some()],
        )?;
        let mut session = step.before;
        if let Some(reservation) = reservation {
            let (card_id, bag): (String, FormBag) = serde_json::from_str(&reservation)?;
            let mut card: CardDetail = self.store.get("cards", &card_id)?;
            card.bag = bag;
            self.save_card(&card)?;
        }
        if let Some(action_id) = step.confirmation {
            let mut action: ActionRecord = self.store.get("actions", &action_id)?;
            action.status = "undone".into();
            self.save_action(&action)?;
        }
        if let Some(deleted) = step.deleted {
            self.restore_deletion(deleted, &mut session)?;
        }
        session.runtime_id = self.runtime_id.clone();
        session.clock_checkpoint = self.clock.monotonic_ms();
        session.is_active = true;
        self.session_view(&mut session).map(Some)
    }
}
