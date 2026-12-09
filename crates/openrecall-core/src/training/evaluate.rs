use crate::{AppError, AppResult, contracts::training::EvaluationMetrics};
use fsrs::{CardPrefixes, CombinedProgressState};
use std::sync::Mutex;

pub fn score_targets(parameters: &[f32], targets: &CardPrefixes) -> AppResult<EvaluationMetrics> {
    score_predictions(predict(parameters, targets, None)?.into_iter())
}

pub(crate) fn check_cancelled(progress: &Mutex<CombinedProgressState>) -> AppResult<()> {
    if progress
        .lock()
        .map_err(|_| AppError::new("trainingFailed"))?
        .want_abort
    {
        return Err(AppError::new("cancelled"));
    }
    Ok(())
}

pub(crate) fn predict(
    parameters: &[f32],
    targets: &CardPrefixes,
    progress: Option<&Mutex<CombinedProgressState>>,
) -> AppResult<Vec<(f32, bool)>> {
    if targets.prefixes.is_empty() {
        return Err(AppError::new("insufficientData"));
    }
    let scheduler = crate::scheduling::fsrs::FsrsScheduler::new(parameters)?;
    if targets.prefixes.iter().any(|prefix| prefix.len < 2)
        || targets.cards.iter().any(|card| {
            card.reviews
                .first()
                .is_some_and(|review| review.delta_t != 0.0)
                || card.reviews.iter().any(|review| {
                    !review.delta_t.is_finite()
                        || review.delta_t < 0.0
                        || !(1..=4).contains(&review.rating)
                })
        })
    {
        return Err(AppError::new("invalidHistory"));
    }
    let mut cancellation = Ok(());
    let probabilities = scheduler.engine.predict_retrievability_from_card_prefixes(
        &targets.cards,
        &targets.prefixes,
        |_| {
            cancellation = progress.map_or(Ok(()), check_cancelled);
            cancellation.is_ok()
        },
    );
    cancellation?;
    Ok(probabilities
        .map_err(|_| AppError::new("invalidHistory"))?
        .into_iter()
        .zip(&targets.prefixes)
        .map(|(probability, prefix)| {
            let target = targets.cards[prefix.card_index as usize].reviews[prefix.len as usize - 1];
            (probability, target.rating > 1)
        })
        .collect())
}

pub(crate) fn score_predictions(
    predictions: impl ExactSizeIterator<Item = (f32, bool)>,
) -> AppResult<EvaluationMetrics> {
    let count = predictions.len();
    if count == 0 {
        return Err(AppError::new("insufficientData"));
    }
    let mut log_loss = 0.0;
    let mut square_error = 0.0;
    for (probability, recalled) in predictions {
        let raw = f64::from(probability);
        if !raw.is_finite() || !(0.0..=1.0).contains(&raw) {
            return Err(AppError::new("invalidPrediction"));
        }
        let outcome = if recalled { 1.0 } else { 0.0 };
        let p = raw.clamp(1e-7, 1.0 - 1e-7);
        log_loss -= outcome * p.ln() + (1.0 - outcome) * (1.0 - p).ln();
        square_error += (outcome - raw).powi(2);
    }
    Ok(EvaluationMetrics {
        log_loss: log_loss / count as f64,
        rmse: (square_error / count as f64).sqrt(),
    })
}
pub fn candidate_acceptable(baseline: EvaluationMetrics, candidate: EvaluationMetrics) -> bool {
    [
        baseline.log_loss,
        candidate.log_loss,
        baseline.rmse,
        candidate.rmse,
    ]
    .iter()
    .all(|v| v.is_finite() && *v >= 0.0)
        && baseline.rmse <= 1.0
        && candidate.rmse <= 1.0
        && baseline.log_loss - candidate.log_loss >= 0.0001 - 1e-12
        && candidate.rmse - baseline.rmse <= 0.0001 + 1e-12
}
