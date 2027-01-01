use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
// Retained for sessions and backups from releases before automatic scheduling.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq, TS)]
#[serde(rename_all = "camelCase")]
pub enum ReviewFilter {
    #[default]
    All,
    New,
    PreviouslyReviewed,
}
#[derive(Clone, Debug)]
pub struct QueueEntry {
    pub card_id: String,
    pub due_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub review_count: u32,
}
pub fn select_due(entries: &[QueueEntry], now: DateTime<Utc>) -> Vec<QueueEntry> {
    let mut due = entries
        .iter()
        .filter(|e| e.due_at <= now)
        .cloned()
        .collect::<Vec<_>>();
    due.sort_by(|a, b| {
        (a.review_count == 0, &a.due_at, &a.created_at, &a.card_id).cmp(&(
            b.review_count == 0,
            &b.due_at,
            &b.created_at,
            &b.card_id,
        ))
    });
    due
}
