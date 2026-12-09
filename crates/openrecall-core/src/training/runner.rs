use super::{
    dataset::TrainingDataset,
    evaluate::{candidate_acceptable, check_cancelled, predict, score_predictions},
};
use crate::{
    AppError, AppResult,
    contracts::training::{DeckEvaluation, EvaluationMetrics},
    domain::profile::TrainingConfig,
};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
#[derive(Clone, Debug)]
pub struct TrainingCandidate {
    pub parameters: Vec<f32>,
    pub baseline: EvaluationMetrics,
    pub candidate: EvaluationMetrics,
    pub per_deck: Vec<DeckEvaluation>,
    pub acceptable: bool,
    pub changed: bool,
}
pub fn train_snapshot(
    dataset: TrainingDataset,
    config: TrainingConfig,
    progress: Arc<Mutex<fsrs::CombinedProgressState>>,
) -> AppResult<TrainingCandidate> {
    if !dataset.eligibility.eligible {
        return Err(AppError::new("insufficientData"));
    }
    config.validate()?;
    if config != dataset.context.config {
        return Err(AppError::new("staleConfiguration"));
    }
    if dataset.holdout_deck_ids.len() != dataset.holdout.cards.len() {
        return Err(AppError::new("invalidHistory"));
    }
    check_cancelled(&progress)?;
    let baseline_predictions = predict(
        &dataset.context.baseline_parameters,
        &dataset.holdout,
        Some(&progress),
    )?;
    let baseline = score_predictions(baseline_predictions.iter().copied())?;
    check_cancelled(&progress)?;
    let result = fsrs::compute_parameters_from_card_prefixes(
        &dataset.train,
        fsrs::ComputeParametersInput {
            train_set: Vec::new(),
            card_ids: None,
            progress: Some(progress.clone()),
            enable_short_term: true,
            enable_sched_penalties: config.schedule_penalties,
            model_version: fsrs::ComputeParametersVersion::Fsrs7,
            num_relearning_steps: None,
            training_config: Some(fsrs::TrainingConfig {
                num_epochs: config.num_epochs.unwrap_or(0) as usize,
                batch_size: config.batch_size as usize,
                seed: config.seed as u64,
                learning_rate: config.learning_rate.unwrap_or(0.0),
                max_seq_len: config.max_seq_len as usize,
                gamma: config.gamma,
            }),
        },
    );
    check_cancelled(&progress)?;
    let parameters = result.map_err(|_| AppError::new("trainingFailed"))?;
    drop(dataset.train);
    let candidate_predictions = predict(&parameters, &dataset.holdout, Some(&progress))?;
    let candidate = score_predictions(candidate_predictions.iter().copied())?;
    let mut targets_by_deck: HashMap<&str, Vec<usize>> = HashMap::new();
    for (index, prefix) in dataset.holdout.prefixes.iter().enumerate() {
        targets_by_deck
            .entry(&dataset.holdout_deck_ids[prefix.card_index as usize])
            .or_default()
            .push(index);
    }
    let mut per_deck = Vec::with_capacity(dataset.context.members.len());
    for member in &dataset.context.members {
        check_cancelled(&progress)?;
        let targets = targets_by_deck.get(member.deck_id.as_str());
        per_deck.push(DeckEvaluation {
            deck_id: member.deck_id.clone(),
            observations: targets.map_or(0, |indices| indices.len() as u32),
            baseline: targets
                .map(|indices| score_predictions(indices.iter().map(|&i| baseline_predictions[i])))
                .transpose()?,
            candidate: targets
                .map(|indices| score_predictions(indices.iter().map(|&i| candidate_predictions[i])))
                .transpose()?,
        });
    }
    check_cancelled(&progress)?;
    let changed =
        parameters != dataset.context.baseline_parameters && parameters != fsrs::DEFAULT_PARAMETERS;
    let acceptable = changed && candidate_acceptable(baseline, candidate);
    Ok(TrainingCandidate {
        parameters,
        baseline,
        candidate,
        per_deck,
        acceptable,
        changed,
    })
}
