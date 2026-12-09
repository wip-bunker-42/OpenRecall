use crate::{
    AppError, AppResult, contracts::training::TrainingEligibility, domain::profile::TrainingConfig,
    scheduling::fsrs::Rating,
};
use fsrs::{CardPrefix, CardPrefixes, CardReviews, FSRSReview};
use serde::{Deserialize, Serialize};
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingObservation {
    pub card_id: String,
    pub deck_id: String,
    pub reviewed_at: String,
    pub rating: Rating,
    pub undone: bool,
    pub deleted: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingMember {
    pub deck_id: String,
    pub deck_name: String,
    pub data_revision: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingContext {
    pub profile_id: String,
    pub members: Vec<TrainingMember>,
    pub config: TrainingConfig,
    pub timezone: String,
    pub day_start_minute: u16,
    pub baseline_parameters: Vec<f32>,
    pub model_revision: String,
}
#[derive(Clone, Debug)]
pub struct TrainingDataset {
    pub train: CardPrefixes,
    pub holdout: CardPrefixes,
    /// Deck IDs in the same order as the card histories in `holdout`.
    pub holdout_deck_ids: Vec<String>,
    pub cutoff_at: Option<String>,
    pub eligibility: TrainingEligibility,
    pub context: TrainingContext,
    pub revision_token: String,
}
pub fn build_dataset(
    history: &[TrainingObservation],
    context: TrainingContext,
) -> AppResult<TrainingDataset> {
    use crate::contracts::training::{DeckContribution, TrainingEligibility};
    use chrono::{DateTime, Utc};
    use sha2::{Digest, Sha256};
    use std::collections::{BTreeMap, HashSet};
    context.config.validate()?;
    crate::scheduling::fsrs::FsrsScheduler::new(&context.baseline_parameters)?;
    let timezone: chrono_tz::Tz = context
        .timezone
        .parse()
        .map_err(|_| AppError::new("invalidTimezone"))?;
    if context.day_start_minute > 1439 {
        return Err(AppError::new("invalidStudyDay"));
    }
    let members = context
        .members
        .iter()
        .map(|m| m.deck_id.as_str())
        .collect::<HashSet<_>>();
    if members.len() != context.members.len() {
        return Err(AppError::new("invalidMembership"));
    }
    type CardKey<'a> = (&'a str, &'a str);
    type TimedRating = (DateTime<Utc>, Rating);
    let mut groups: BTreeMap<CardKey<'_>, Vec<TimedRating>> = BTreeMap::new();
    for row in history
        .iter()
        .filter(|r| !r.undone && !r.deleted && members.contains(r.deck_id.as_str()))
    {
        let at = row
            .reviewed_at
            .parse()
            .map_err(|_| AppError::new("invalidHistory"))?;
        groups
            .entry((&row.deck_id, &row.card_id))
            .or_default()
            .push((at, row.rating));
    }
    let mut histories = Vec::with_capacity(groups.len());
    let mut deck_ids = Vec::with_capacity(groups.len());
    let mut points = vec![];
    let mut days = HashSet::new();
    let mut again = 0;
    let mut distinct_cards = 0;
    let mut contributions: BTreeMap<&str, (u32, u32)> = BTreeMap::new();
    for ((deck, _), mut events) in groups {
        let card_index =
            u32::try_from(histories.len()).map_err(|_| AppError::new("invalidHistory"))?;
        events.sort_by_key(|(at, _)| *at);
        events.truncate(usize::from(context.config.max_seq_len));
        let mut reviews = Vec::with_capacity(events.len());
        if events.len() > 1 {
            distinct_cards += 1;
            let counts = contributions.entry(deck).or_default();
            counts.0 += (events.len() - 1) as u32;
            counts.1 += 1;
        }
        for (index, &(at, rating)) in events.iter().enumerate() {
            let delta = if index == 0 {
                0.0
            } else {
                crate::domain::time::elapsed_days(events[index - 1].0, at)
            };
            reviews.push(FSRSReview {
                rating: rating.number(),
                delta_t: delta,
            });
            if index > 0 {
                points.push((
                    at,
                    CardPrefix {
                        card_index,
                        len: (index + 1) as u32,
                    },
                ));
                days.insert(crate::domain::time::study_date(
                    at,
                    timezone,
                    context.day_start_minute,
                ));
                again += u32::from(rating == Rating::Again);
            }
        }
        histories.push(reviews);
        deck_ids.push(deck);
    }
    // Card indices follow deck/card order. Equal timestamps stay in the same partition.
    points.sort_by_key(|(at, prefix)| (*at, prefix.card_index));
    let cutoff = points.get(points.len() * 4 / 5).map(|(at, _)| *at);
    let boundary = points.partition_point(|(at, _)| cutoff.is_some_and(|cut| *at < cut));
    let (train_points, holdout_points) = points.split_at(boundary);
    let train = compact_partition(
        &histories,
        train_points.iter().map(|&(_, prefix)| prefix).collect(),
    );
    let holdout = compact_partition(
        &histories,
        holdout_points.iter().map(|&(_, prefix)| prefix).collect(),
    );
    let holdout_deck_ids = holdout
        .cards
        .iter()
        .map(|card| deck_ids[card.card_id as usize].to_owned())
        .collect();
    let total = points.len() as u32;
    let contribution_rows = context
        .members
        .iter()
        .map(|m| {
            let (observations, cards) = contributions
                .get(m.deck_id.as_str())
                .copied()
                .unwrap_or_default();
            DeckContribution {
                deck_id: m.deck_id.clone(),
                deck_name: m.deck_name.clone(),
                observations,
                cards,
            }
        })
        .collect();
    let eligibility = super::eligibility::assess(TrainingEligibility {
        eligible: false,
        usable_observations: total,
        distinct_cards,
        study_days: days.len() as u32,
        again_count: again,
        recalled_count: total - again,
        train_count: train.prefixes.len() as u32,
        holdout_count: holdout.prefixes.len() as u32,
        holdout_cards: holdout.cards.len() as u32,
        unmet_conditions: vec![],
        contributions: contribution_rows,
    });
    let mut revisions = context
        .members
        .iter()
        .map(|m| (&m.deck_id, &m.data_revision))
        .collect::<Vec<_>>();
    revisions.sort();
    let source = serde_json::to_vec(&serde_json::json!([
        crate::domain::profile::engine_revision(),
        context.profile_id,
        context.model_revision,
        context.baseline_parameters,
        context.config,
        context.timezone,
        context.day_start_minute,
        revisions
    ]))?;
    let revision_token = Sha256::digest(source)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    Ok(TrainingDataset {
        train,
        holdout,
        holdout_deck_ids,
        cutoff_at: cutoff.map(|t| t.to_rfc3339()),
        eligibility,
        context,
        revision_token,
    })
}

fn compact_partition(histories: &[Vec<FSRSReview>], mut prefixes: Vec<CardPrefix>) -> CardPrefixes {
    let mut longest = vec![0; histories.len()];
    for prefix in &prefixes {
        let len = &mut longest[prefix.card_index as usize];
        *len = (*len).max(prefix.len as usize);
    }
    let mut indices = vec![0; histories.len()];
    let mut cards = Vec::new();
    for (index, (reviews, len)) in histories.iter().zip(longest).enumerate() {
        if len > 0 {
            indices[index] = cards.len() as u32;
            cards.push(CardReviews {
                card_id: index as i64,
                reviews: reviews[..len].to_vec(),
            });
        }
    }
    for prefix in &mut prefixes {
        prefix.card_index = indices[prefix.card_index as usize];
    }
    CardPrefixes { cards, prefixes }
}
