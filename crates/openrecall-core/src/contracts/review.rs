use crate::scheduling::fsrs::Rating;
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum ReviewMode {
    Standard,
    Spelling,
}
use crate::{
    domain::card::{CardDetail, CardForm},
    scheduling::{fsrs::RatingPreviews, queue::ReviewFilter},
};
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, TS)]
#[serde(rename_all = "camelCase")]
pub struct ReviewResult {
    pub card_id: String,
    pub rating: Rating,
    pub interval_seconds: f64,
    pub due_at: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RateInput {
    pub session_id: String,
    pub presentation_id: String,
    pub rating: Rating,
    pub action_id: String,
    pub expected_card_revision: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeleteReviewCardInput {
    pub session_id: String,
    pub display_id: String,
    pub expected_card_revision: String,
    pub action_id: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ChoiceSubmission {
    Selected { choice_ids: Vec<String> },
    Unknown,
}

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConfirmChoicesInput {
    pub session_id: String,
    pub presentation_id: String,
    pub expected_card_revision: String,
    pub action_id: String,
    pub submission: ChoiceSubmission,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CopyQuestionInput {
    pub session_id: String,
    pub display_id: String,
    pub expected_card_revision: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ChoiceFeedbackFrame {
    pub feedback_id: String,
    pub card_id: String,
    pub card_revision: String,
    pub session_id: String,
    pub form: CardForm,
    pub order: Vec<String>,
    pub selected_ids: Vec<String>,
    pub missed_ids: Vec<String>,
    pub incorrect_ids: Vec<String>,
    pub unknown: bool,
    pub last_review: Option<ReviewResult>,
    pub filter: ReviewFilter,
    pub progress: Progress,
    pub next_due_at: Option<String>,
    pub can_undo: bool,
}
use serde::{Deserialize, Serialize};
use ts_rs::TS;
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, TS)]
#[serde(rename_all = "camelCase")]
pub struct FilterChange {
    pub at: String,
    pub from: ReviewFilter,
    pub to: ReviewFilter,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub current: u32,
    pub total: u32,
    pub completed: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ReviewFrame {
    pub choices: Option<crate::domain::session::ChoicePresentation>,
    pub mode: ReviewMode,
    pub can_rate: bool,
    pub preview_due_at: Option<RatingDueDates>,
    pub last_review: Option<ReviewResult>,
    pub session_id: String,
    pub filter: ReviewFilter,
    pub presentation_id: String,
    pub card: CardDetail,
    pub form: CardForm,
    pub answer_revealed: bool,
    pub previews: Option<RatingPreviews>,
    pub progress: Progress,
    pub next_due_at: Option<String>,
    pub card_revision: String,
    pub can_undo: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RatingDueDates {
    pub again: String,
    pub hard: String,
    pub good: String,
    pub easy: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct EmptyFilterView {
    pub last_review: Option<ReviewResult>,
    pub session_id: String,
    pub filter: ReviewFilter,
    pub next_due_at: Option<String>,
    pub progress: Progress,
    pub can_undo: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub last_review: Option<ReviewResult>,
    pub session_id: String,
    pub filter: ReviewFilter,
    pub filter_changes: Vec<FilterChange>,
    pub started_at: String,
    pub ended_at: String,
    pub wall_ms: u64,
    pub active_ms: u64,
    pub attempts: u32,
    pub unique_cards: u32,
    pub new_cards: u32,
    pub ratings: [u32; 4],
    pub mean_response_ms: Option<f64>,
    pub matching_due_remaining: u32,
    pub all_due_remaining: u32,
    pub next_due_at: Option<String>,
    pub can_undo: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(tag = "state", content = "payload", rename_all = "camelCase")]
pub enum ReviewView {
    Question(Box<ReviewFrame>),
    ChoiceFeedback(Box<ChoiceFeedbackFrame>),
    EmptyFilter(EmptyFilterView),
    Summary(SessionSummary),
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SessionTiming {
    pub active_ms: u64,
    pub question_ms: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ResumableSession {
    pub session_id: String,
    pub deck_id: String,
    pub filter: ReviewFilter,
    pub started_at: String,
    pub attempts: u32,
}
