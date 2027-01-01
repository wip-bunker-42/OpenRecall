use crate::{
    App, AppError, AppResult, contracts::statistics::PeriodStatistics, domain::time::study_date,
};

fn period(label: &str, p: &PeriodStatistics) -> String {
    let [again, hard, good, easy] = p.rating_counts;
    let rate = p
        .observed_recall_rate
        .map(|v| format!("{:.1}%", v * 100.0))
        .unwrap_or_else(|| "غير متاح".into());
    let mean = p
        .mean_response_ms
        .map(|v| format!("{:.1} ثانية", v / 1000.0))
        .unwrap_or_else(|| "غير متاح".into());
    format!(
        "{label} — محاولات {}، بطاقات مختلفة {}، نسبة التذكر {rate}، وقت المذاكرة {:.1} دقيقة، متوسط الإجابة {mean}، نسيت {again}، بصعوبة {hard}، بشكل طبيعي {good}، بسهولة {easy}",
        p.attempts,
        p.unique_cards,
        p.active_ms as f64 / 60000.0
    )
}

impl App {
    /// Build the report from the same statistics as the library and deck views.
    /// Never copy card content, review IDs or free typing attempts.
    pub fn statistics_copy_text(&self) -> AppResult<String> {
        let settings = self.store.settings()?;
        let zone = settings
            .timezone
            .parse()
            .map_err(|_| AppError::new("invalidTimezone"))?;
        let today = study_date(self.clock.now(), zone, settings.day_start_minute);
        let library = self.library_statistics()?;
        let decks = self.deck_list()?;
        let mut lines = vec![
            format!(
                "إحصائيات OpenRecall — يوم المذاكرة {today} ({})",
                settings.timezone
            ),
            format!(
                "المجموعات {}، البطاقات {}، المستحقة الآن {}، الجديدة {}",
                decks.len(),
                decks.iter().map(|d| d.logical_cards as u64).sum::<u64>(),
                decks.iter().map(|d| d.due_now as u64).sum::<u64>(),
                decks.iter().map(|d| d.new_cards as u64).sum::<u64>()
            ),
            format!(
                "انتهت مراجعاتها اليوم {}، منها كلمات الإملاء {}",
                library.today.completed_for_day, library.spelling_completed_today
            ),
            period("المكتبة اليوم", &library.today),
        ];
        for deck in decks {
            let stats = self.deck_statistics(&deck.id)?;
            let p = stats.phases;
            lines.push(format!(
                "\nالمجموعة — {}",
                deck.name.replace(['\r', '\n'], " ")
            ));
            lines.push(format!(
                "بطاقات {}، صيغ {}، جديدة {}، تعلّم {}، مراجعة {}، إعادة تعلّم {}",
                stats.cards, stats.forms, p.new, p.learning, p.review, p.relearning
            ));
            lines.push(format!(
                "مستحقة الآن {}، لاحقًا اليوم {}، انتهت مراجعاتها اليوم {}",
                stats.due_now, stats.due_later_today, stats.today.completed_for_day
            ));
            if let Some(next) = stats.next_due_at {
                lines.push(format!("الاستحقاق القادم {next}"));
            }
            lines.push(period("اليوم", &stats.today));
            lines.push(period("آخر 7 أيام", &stats.last_7_days));
            lines.push(period("آخر 30 يومًا", &stats.last_30_days));
            lines.push(period("كل الوقت", &stats.all_time));
        }
        if !library.daily_history.is_empty() {
            lines.push("\nالإنجاز اليومي للمكتبة — عدد البطاقات التي انتهت مراجعاتها".into());
            for day in library.daily_history.iter().rev() {
                lines.push(format!(
                    "{} — {}",
                    day.date, day.statistics.completed_for_day
                ));
            }
        }
        Ok(lines.join("\n"))
    }
}
