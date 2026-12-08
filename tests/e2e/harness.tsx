// Browser-only presentation adapter. Native tests establish real persistence/scheduling.
// This HTML entry is absent from the production Vite build.
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/noto-sans-arabic';
import '../../src/styles/global.css';
import { App } from '../../src/app/App';
import { createApi } from '../../src/shared/api';
import { bootstrapFixture, deckFixture, nativeFixture } from '../../src/test/mockApi';
import { cardFixture, importFixture } from '../../src/test/cardFixtures';
import {
  profileFixture,
  eligibilityFixture,
  statisticsFixture,
} from '../../src/test/profileFixtures';
import {
  questionFixture,
  revealedFixture,
  completedFixture,
  essayFixture,
  choiceFixture,
  choiceFeedbackFixture,
} from '../../src/test/reviewFixtures';
import type { Request } from '../../src/shared/generated/Request';
import type { Response } from '../../src/shared/generated/Response';
import type { ReviewView } from '../../src/shared/generated/ReviewView';
import type { CardDetail } from '../../src/shared/generated/CardDetail';
import {
  spellingDeck,
  spellingCard,
  spellingConfig,
  spellingQuestion,
  sourceContext,
} from '../../src/test/spellingFixtures';
let spellingSource = structuredClone(spellingConfig);
let spellingMode = false;
let spellingReviewed = false;
let beforeGrade: ReviewView = structuredClone(questionFixture);
let excluded = false;
const decks = structuredClone([deckFixture]);
let cards: CardDetail[] = structuredClone([cardFixture]);
let settings = structuredClone(bootstrapFixture.settings);
let review: ReviewView = structuredClone(questionFixture);
const typed = new URLSearchParams(location.search).get('typed');
const profiles = structuredClone([profileFixture]);
const calls: Request[] = [];
Object.assign(window, { presentationCalls: calls });
const api = createApi(async (r) => {
  calls.push(r);
  let payload: unknown;
  switch (r.kind) {
    case 'bootstrap':
      payload = { ...bootstrapFixture, decks, settings };
      break;
    case 'listDecks':
      payload = decks;
      break;
    case 'getDeck':
      payload = decks.find((d) => d.id === r.payload.deckId);
      break;
    case 'createDeck': {
      const deck = { ...deckFixture, id: crypto.randomUUID(), name: r.payload.name };
      decks.push(deck);
      payload = deck;
      break;
    }
    case 'renameDeck': {
      const deck = decks.find((d) => d.id === r.payload.deckId)!;
      deck.name = r.payload.name;
      payload = deck;
      break;
    }
    case 'deleteDeck':
      decks.splice(
        decks.findIndex((d) => d.id === r.payload.deckId),
        1,
      );
      payload = { id: r.payload.deckId };
      break;
    case 'listCards': {
      const query = r.payload.query.toLocaleLowerCase();
      const items = cards.filter(
        (c) =>
          c.deckId === r.payload.deckId &&
          c.forms.some((form) => form.front.toLocaleLowerCase().includes(query)),
      );
      payload = { items, total: items.length, page: 1, pageSize: 20 };
      break;
    }
    case 'getCard':
      payload = cards.find((c) => c.id === r.payload.cardId);
      break;
    case 'createCard':
    case 'updateCard': {
      const card = {
        ...cardFixture,
        id: r.kind === 'updateCard' ? r.payload.cardId : crypto.randomUUID(),
        forms: r.payload.draft.forms.map(({ multipleChoice, ...form }) => {
          const choices =
            multipleChoice?.choices.map(({ id, key, text }) => ({ id: id ?? key, text })) ?? [];
          return {
            ...form,
            id: form.id ?? crypto.randomUUID(),
            multipleChoice: multipleChoice && {
              choices,
              selectionMode: multipleChoice.selectionMode,
              shuffleChoices: multipleChoice.shuffleChoices,
              correctChoiceIds: choices
                .filter((_, index) =>
                  multipleChoice.correctChoiceKeys.includes(multipleChoice.choices[index].key),
                )
                .map((choice) => choice.id),
            },
          };
        }),
      };
      cards = [...cards.filter((c) => c.id !== card.id), card];
      payload = card;
      break;
    }
    case 'deleteCard':
      excluded = cards.find((c) => c.id === r.payload.cardId)?.deckId === spellingDeck.id;
      cards = cards.filter((c) => c.id !== r.payload.cardId);
      payload = { id: r.payload.cardId };
      break;
    // Fixed presentation fixtures only: extraction, persistence and FSRS belong to native tests.
    case 'createSpellingDeck':
      spellingSource = {
        ...spellingSource,
        sourceDeckId: r.payload.sourceDeckId,
        sourceDeckName: decks.find((d) => d.id === r.payload.sourceDeckId)!.name,
      };
      decks.push(structuredClone(spellingDeck));
      cards.push(structuredClone(spellingCard));
      payload = { deck: spellingDeck, config: spellingSource, addedWords: 1 };
      break;
    case 'getSpellingConfig':
      payload = {
        ...spellingSource,
        sourceDeckId: decks.some((d) => d.id === spellingSource.sourceDeckId)
          ? spellingSource.sourceDeckId
          : null,
      };
      break;
    case 'setSpellingSource':
      spellingSource = {
        ...spellingSource,
        sourceDeckId: r.payload.sourceDeckId,
        sourceDeckName: decks.find((d) => d.id === r.payload.sourceDeckId)!.name,
        revision: crypto.randomUUID(),
      };
      payload = { deck: spellingDeck, config: spellingSource, addedWords: 0 };
      break;
    case 'rescanSpellingSource':
      payload = { deck: spellingDeck, config: spellingSource, addedWords: 0 };
      break;
    case 'listSpellingExclusions':
      payload = {
        items: excluded
          ? [{ deckId: spellingDeck.id, canonical: 'english', excludedAt: '2026-10-24T12:00:00Z' }]
          : [],
        total: excluded ? 1 : 0,
        page: 1,
        pageSize: 20,
      };
      break;
    case 'allowSpellingWord':
      excluded = false;
      cards.push(structuredClone(spellingCard));
      payload = { deck: spellingDeck, config: spellingSource, addedWords: 1 };
      break;
    case 'listSpellingSources':
      payload = {
        items: [
          {
            ...sourceContext,
            availability: decks.some((d) => d.id === spellingSource.sourceDeckId)
              ? 'current'
              : 'deleted',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      };
      break;
    case 'getLibraryStatistics':
      payload = {
        today: { ...statisticsFixture.today, completedForDay: spellingReviewed ? 1 : 0 },
        spellingCompletedToday: spellingReviewed ? 1 : 0,
        dailyHistory: [],
      };
      break;
    case 'previewImport':
      if (r.payload.text === 'invalid') throw { code: 'invalidJson' };
      payload = typed
        ? {
            ...importFixture,
            cards: [
              {
                ...importFixture.cards[0],
                variants: [],
                primary: {
                  ...importFixture.cards[0].primary,
                  front: 'Which city?',
                  back: '',
                  questionType: 'multipleChoice',
                  multipleChoice: {
                    selectionMode: 'multiple',
                    shuffleChoices: true,
                    choices: [
                      { key: 'a', id: null, text: 'Cairo' },
                      { key: 'b', id: null, text: 'Rome' },
                    ],
                    correctChoiceKeys: ['a'],
                  },
                },
              },
            ],
          }
        : importFixture;
      break;
    case 'commitImport':
      payload = { insertedCards: 1, insertedForms: 1, excludedCards: 1, excludedForms: 2 };
      break;
    case 'getDefaultSettings':
      payload = bootstrapFixture.settings;
      break;
    case 'saveSettings':
      settings = { ...r.payload.settings, revision: crypto.randomUUID() };
      payload = settings;
      break;
    case 'getDeckStatistics':
      payload = statisticsFixture;
      break;
    case 'listProfiles':
      payload = profiles;
      break;
    case 'getProfile':
      payload = profiles[0];
      break;
    case 'getTrainingEligibility':
      payload = eligibilityFixture;
      break;
    case 'listTrainingRuns':
      payload = [];
      break;
    case 'createProfile': {
      const profile = {
        ...profileFixture,
        id: crypto.randomUUID(),
        name: r.payload.name,
        memberDeckIds: [],
      };
      profiles.push(profile);
      payload = profile;
      break;
    }
    case 'startSession':
      spellingMode = decks.find((d) => d.id === r.payload.deckId)?.kind === 'spelling';
      review = structuredClone(
        spellingMode
          ? spellingQuestion
          : typed === 'essay'
            ? essayFixture
            : typed === 'choice'
              ? choiceFixture
              : questionFixture,
      );
      if (typed === 'choice' && review.state === 'question' && review.payload.form.multipleChoice)
        review.payload.form.multipleChoice.selectionMode = 'multiple';
      payload = review;
      break;
    case 'readSession':
    case 'resumeSession':
      payload = review;
      break;
    case 'revealAnswer':
      review = structuredClone(revealedFixture);
      payload = review;
      break;
    case 'confirmChoices':
      beforeGrade = structuredClone(review);
      if (review.state !== 'question' || !review.payload.choices)
        throw new Error('No choice fixture');
      if (
        r.payload.submission.kind === 'selected' &&
        r.payload.submission.choiceIds.join() === 'a'
      ) {
        review = {
          ...review,
          payload: {
            ...review.payload,
            canRate: true,
            previews: revealedFixture.payload.previews,
            choices: { ...review.payload.choices, selectedIds: ['a'], confirmedCorrect: true },
          },
        };
      } else review = structuredClone(choiceFeedbackFixture);
      payload = review;
      break;
    case 'continueChoiceFeedback':
      review = structuredClone(completedFixture);
      payload = review;
      break;
    case 'rateCard':
      beforeGrade = structuredClone(review);
      spellingReviewed = spellingMode;
      review = structuredClone(completedFixture);
      payload = review;
      break;
    case 'endSession':
      review = structuredClone(completedFixture);
      payload = review;
      break;
    case 'undoReview':
      spellingReviewed = false;
      review = structuredClone(spellingMode || typed ? beforeGrade : revealedFixture);
      payload = review;
      break;
    case 'setReviewFilter':
      review =
        r.payload.filter === 'previouslyReviewed'
          ? {
              state: 'emptyFilter',
              payload: {
                sessionId: 'session-1',
                filter: r.payload.filter,
                nextDueAt: null,
                progress: { current: 0, total: 0, completed: 0 },
                canUndo: false,
                lastReview: null,
              },
            }
          : {
              state: 'question',
              payload: {
                ...(spellingMode ? spellingQuestion : revealedFixture).payload,
                filter: r.payload.filter,
              },
            };
      payload = review;
      break;
    case 'setSessionActivity':
      payload = { activeMs: 0, questionMs: 0 };
      break;
    case 'closeSession':
      payload = { id: r.payload.sessionId };
      break;
    default:
      throw new Error(`Uncontracted presentation request: ${r.kind}`);
  }
  return { kind: r.kind, payload } as Response;
});
const report = {
  exportId: 'export',
  path: 'Downloads/OpenRecall.json',
  bytes: 1000,
  payloadSha256: 'digest',
};
const native = {
  ...nativeFixture,
  async exportBackup() {
    return report;
  },
  async pickBackupForPreview() {
    return {
      id: 'preview',
      expectedLibraryRevision: 'rev',
      exportedAt: '2026-10-25T00:00:00Z',
      cards: 1,
      forms: 2,
      decks: 1,
      reviews: 0,
      profiles: 1,
      formatVersion: 1,
    };
  },
  async restoreBackup() {
    return { safetyBackup: report, cards: 1, decks: 1 };
  },
};
createRoot(document.getElementById('root')!).render(<App api={api} native={native} />);
