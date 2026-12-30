mod common;
use common::{spelling, *};
use serde_json::{Value, json};

fn deletion(frame: &Value) -> Value {
    json!({"sessionId":frame["sessionId"],"displayId":frame["presentationId"],
        "expectedCardRevision":frame["cardRevision"],"actionId":uuid::Uuid::new_v4().to_string()})
}

#[test]
fn delete_advances_once_and_undo_recovers_revealed_form_and_next_bag() {
    let mut f = Fixture::new();
    let d = f.deck("session");
    let first = f.card(&d, "one", "answer");
    f.advance(1);
    let next = f.card(&d, "two", "answer");
    let start = f.call("startSession", json!({"deckId":d}));
    let session = json!({"sessionId":start["payload"]["sessionId"]});
    let frame = f.call("revealAnswer", session.clone())["payload"].clone();
    let before = f.call("getCard", json!({"cardId":next}));
    let input = deletion(&frame);
    let mut stale = input.clone();
    stale["expectedCardRevision"] = json!("stale");
    assert!(
        f.app
            .execute_json(json!({"kind":"deleteReviewCard","payload":stale}))
            .is_err()
    );
    for _ in 0..2 {
        let advanced = f.call("deleteReviewCard", input.clone());
        assert_eq!(advanced["payload"]["card"]["id"], next);
        assert_eq!(advanced["payload"]["canUndo"], true);
        assert_eq!(f.call("getDeck", json!({"deckId":d}))["logicalCards"], 1);
    }
    f.reopen();
    let restored = f.call("undoReview", session);
    assert_eq!(restored["payload"]["card"]["id"], first);
    assert_eq!(
        restored["payload"]["presentationId"],
        frame["presentationId"]
    );
    assert_eq!(restored["payload"]["answerRevealed"], true);
    assert_eq!(
        f.call("getCard", json!({"cardId":next}))["bag"],
        before["bag"]
    );
    assert!(
        f.app
            .execute_json(json!({"kind":"deleteReviewCard","payload":input}))
            .is_err()
    );
}

#[test]
fn last_spelling_card_can_be_restored_with_origins_and_no_exclusion() {
    let mut f = Fixture::new();
    let source = f.deck("words");
    f.card(&source, "Hello", "مرحبا");
    let d = spelling::create(&mut f, &source)["deck"]["id"].clone();
    let frame = f.call("startSession", json!({"deckId":d}))["payload"].clone();
    let before = spelling::snapshot(&mut f);
    let result = f.call("deleteReviewCard", deletion(&frame));
    assert_eq!(result["state"], "summary");
    assert_eq!(result["payload"]["canUndo"], true);
    assert!(spelling::keys(&f, d.as_str().unwrap()).is_empty());
    let restored = f.call("undoReview", json!({"sessionId":frame["sessionId"]}));
    assert_eq!(restored["payload"]["card"]["id"], frame["card"]["id"]);
    let after = spelling::snapshot(&mut f);
    for key in ["words", "origins", "snapshots", "exclusions"] {
        assert_eq!(after["spelling"][key], before["spelling"][key]);
    }
}

#[test]
fn undo_tracks_reveal_filter_and_manual_end() {
    let mut f = Fixture::new();
    let d = f.deck("steps");
    f.card(&d, "q", "a");
    let frame = f.call("startSession", json!({"deckId":d}))["payload"].clone();
    let session = json!({"sessionId":frame["sessionId"]});
    f.call("revealAnswer", session.clone());
    assert_eq!(
        f.call("undoReview", session.clone())["payload"]["answerRevealed"],
        false
    );
    f.call(
        "setReviewFilter",
        json!({"sessionId":frame["sessionId"],"filter":"previouslyReviewed"}),
    );
    assert_eq!(
        f.call("undoReview", session.clone())["payload"]["filter"],
        "all"
    );
    f.call("endSession", session.clone());
    assert_eq!(
        f.call("undoReview", session)["payload"]["presentationId"],
        frame["presentationId"]
    );
}

#[test]
fn deleting_a_due_card_restores_prior_sessions_memory_and_history_atomically() {
    let mut f = Fixture::new();
    let d = f.deck("due");
    let id = f.card(&d, "q", "a");
    let first = f.call("startSession", json!({"deckId":d}))["payload"].clone();
    f.call("revealAnswer", json!({"sessionId":first["sessionId"]}));
    f.call("rateCard",json!({"sessionId":first["sessionId"],"presentationId":first["presentationId"],"expectedCardRevision":first["cardRevision"],"actionId":uuid::Uuid::new_v4().to_string(),"rating":"again"}));
    f.advance(61);
    let frame = f.call("startSession", json!({"deckId":d}))["payload"].clone();
    let before = spelling::snapshot(&mut f);
    let input = deletion(&frame);
    let db = rusqlite::Connection::open(f.dir.path().join("test.sqlite3")).unwrap();
    db.execute_batch("CREATE TRIGGER reject_step BEFORE INSERT ON review_steps BEGIN SELECT RAISE(ABORT,'injected'); END").unwrap();
    assert!(
        f.app
            .execute_json(json!({"kind":"deleteReviewCard","payload":input}))
            .is_err()
    );
    assert_eq!(spelling::snapshot(&mut f)["reviews"], before["reviews"]);
    db.execute_batch("DROP TRIGGER reject_step").unwrap();
    f.call("deleteReviewCard", input);
    let deleted = spelling::snapshot(&mut f);
    assert_eq!(deleted["reviews"], json!([]));
    assert_eq!(deleted["cards"], json!([]));
    f.call("undoReview", json!({"sessionId":frame["sessionId"]}));
    let after = spelling::snapshot(&mut f);
    assert_eq!(after["reviews"], before["reviews"]);
    let restored = f.call("getCard", json!({"cardId":id}));
    for key in ["memory", "reviewCount", "dueAt", "bag", "forms"] {
        assert_eq!(restored[key], frame["card"][key]);
    }
    assert_eq!(
        f.call("readSession", json!({"sessionId":first["sessionId"]}))["payload"]["attempts"],
        1
    );
}
