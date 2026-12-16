import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Gift,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  XCircle,
  BookOpen,
  Search,
  X,
  Settings,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  getSoundSettings,
  setSoundEnabled,
  setSoundVolume,
  playCorrectSound,
  playIncorrectSound,
  playScoringSound,
  playTileRevealSound,
  unlockAudio,
} from "./sound.js";
import {
  loadQuestionBank,
  saveQuestionBank,
  isLikelyDuplicate,
  makeBankItem,
} from "./questionBank.js";
import { getDisplaySettings, saveDisplaySettings } from "./displaySettings.js";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { save, open } from "@tauri-apps/plugin-dialog";
import { writeTextFile, readTextFile } from "@tauri-apps/plugin-fs";
const H = "transition-colors hover:bg-yellow-300 hover:text-slate-950",
  KEY = "quiz-show-stage-8c-library-v1",
  TIMES = {
    wrong: 1200,
    correct: 3000,
    letter: 800,
    points: 3000,
    score: 900,
    finish: 4300,
  };
const SAMPLE = [
  {
    id: "q1",
    category: "General Knowledge",
    text: "Which planet is known as the Red Planet?",
    choices: ["Venus", "Mars", "Jupiter", "Mercury"],
    correctChoiceIndex: 1,
    explanation:
      "Iron minerals in the Martian soil give Mars its reddish appearance.",
  },
  {
    id: "q2",
    category: "Maths",
    text: "What is 12 × 8?",
    choices: ["88", "94", "96", "108"],
    correctChoiceIndex: 2,
    explanation: "12 multiplied by 8 equals 96.",
  },
  {
    id: "q3",
    category: "Bible",
    text: "In which Gospel is the parable of the Good Samaritan found?",
    choices: ["Matthew", "Mark", "Luke", "John"],
    correctChoiceIndex: 2,
    explanation: "The parable is recorded in Luke 10.",
  },
];
const uid = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  cloneQuestions = (qs) => qs.map((q) => ({ ...q, choices: [...q.choices] })),
  blankQuestion = () => ({
    id: uid("q"),
    category: "",
    text: "",
    choices: ["", "", "", ""],
    correctChoiceIndex: null,
    explanation: "",
  });
const shuffle = (input) => {
    const a = [...input];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },
  makeTiles = (count) =>
    Array.from({ length: count + 1 }, (_, i) => ({
      id: `t${i}`,
      label: String.fromCharCode(65 + i),
      used: false,
      revealedPoints: undefined,
    }));
const defaultQuiz = () => ({
    id: uid("quiz"),
    title: "Assembly Quiz",
    description:
      "A lively two-team quiz for an assembly or all-age church gathering.",
    questions: cloneQuestions(SAMPLE),
    starter: "random",
    scoringMode: "mystery",
    fixedPoints: 1,
    wrongMode: "keep",
    editedAt: new Date().toISOString(),
  }),
  fmt = (v) =>
    new Date(v).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const problems = (q) => {
  const p = [];
  if (!q.text.trim()) p.push("Add the question wording");
  q.choices.forEach((x, i) => {
    if (!x.trim()) p.push(`Fill in answer ${String.fromCharCode(65 + i)}`);
  });
  const n = q.choices.map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (new Set(n).size !== n.length) p.push("Make each answer different");
  if (q.correctChoiceIndex === null) p.push("Choose the correct answer");
  return p;
};
export default function App() {
  const initialDisplaySettings = getDisplaySettings();
  const [screen, setScreen] = useState(
      initialDisplaySettings.showWelcome ? "welcome" : "library",
    ),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("edited-desc"),
    [notice, setNotice] = useState(null),
    [deleteTarget, setDeleteTarget] = useState(null),
    [lastDeleted, setLastDeleted] = useState(null),
    [soundSettings, setSoundSettingsState] = useState(() => getSoundSettings()),
    [questionBank, setQuestionBank] = useState(() => loadQuestionBank()),
    [bankOpen, setBankOpen] = useState(false),
    [bankSearch, setBankSearch] = useState(""),
    [bankCategory, setBankCategory] = useState("all"),
    [bankSort, setBankSort] = useState("newest"),
    [bankEditItem, setBankEditItem] = useState(null),
    [bankDeleteTarget, setBankDeleteTarget] = useState(null),
    [lastDeletedBankQuestion, setLastDeletedBankQuestion] = useState(null);
  const importRef = useRef(null),
    restoreRef = useRef(null),
    scoreBagRef = useRef(shuffle([1, 2, 3, 4, 5, 6]));
  const gameTimersRef = useRef([]);
 const draggedQuestionIdRef = useRef(null);
 const [dragOverQuestionId, setDragOverQuestionId] = useState(null);
  const [library, setLibrary] = useState([]),
    [activeQuizId, setActiveQuizId] = useState(null),
    [ready, setReady] = useState(false),
    [saved, setSaved] = useState(true);
  const [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [questions, setQuestions] = useState([]),
    [starter, setStarter] = useState("random"),
    [scoringMode, setScoringMode] = useState("mystery"),
    [fixedPoints, setFixedPoints] = useState(1),
    [wrongMode, setWrongMode] = useState("keep"),
    [editIndex, setEditIndex] = useState(0),
    [questionDeleteTarget, setQuestionDeleteTarget] = useState(null),
    [lastDeletedQuestion, setLastDeletedQuestion] = useState(null);
  const [teams, setTeams] = useState({
      blue: { id: "blue", name: "Blue Team", score: 0 },
      red: { id: "red", name: "Red Team", score: 0 },
    }),
    [activeTeam, setActiveTeam] = useState("blue"),
    [questionIndex, setQuestionIndex] = useState(0),
    [selectedAnswer, setSelectedAnswer] = useState(null),
    [phase, setPhase] = useState("answering"),
    [wrongChoices, setWrongChoices] = useState([]),
    [wrongFlash, setWrongFlash] = useState(null),
    [tiles, setTiles] = useState(() => makeTiles(SAMPLE.length)),
    [finaleTileValues, setFinaleTileValues] = useState({}),
    [selectedTileId, setSelectedTileId] = useState(null),
    [tilePhase, setTilePhase] = useState("idle"),
    [pointsWon, setPointsWon] = useState(null),
    [celebratingTeam, setCelebratingTeam] = useState(null),
    [readyForNext, setReadyForNext] = useState(false),
    [history, setHistory] = useState([]),
    [paused, setPaused] = useState(false),
    [gameSuspended, setGameSuspended] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("settings");
  const [settingsReturnScreen, setSettingsReturnScreen] = useState("library");
  const [displaySettings, setDisplaySettingsState] = useState(
    initialDisplaySettings,
  );
  const updateDisplaySetting = (key, value) => {
    const next = saveDisplaySettings({ ...displaySettings, [key]: value });
    setDisplaySettingsState(next);
  };

  useEffect(() => {
    if (!window.__TAURI_INTERNALS__) return;
    const prepareAndShowWindow = async () => {
      const appWindow = getCurrentWindow();
      try {
        if (initialDisplaySettings.launchMaximized) {
          await appWindow.maximize();
        } else {
          await appWindow.unmaximize();
        }
      } catch (error) {
        console.error("Could not apply window preference:", error);
      } finally {
        try {
          await appWindow.show();
        } catch (error) {
          console.error("Could not show QuizSpark window:", error);
        }
      }
    };
    prepareAndShowWindow();
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY),
        data = raw === null ? null : JSON.parse(raw);
      setLibrary(Array.isArray(data) ? data : [defaultQuiz()]);
    } catch {
      setLibrary([defaultQuiz()]);
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (screen !== "welcome") return;
    const timer = setTimeout(() => setScreen("library"), 4000);
    return () => clearTimeout(timer);
  }, [screen]);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(KEY, JSON.stringify(library));
      } catch {}
  }, [library, ready]);
  const loadQuiz = (q, next) => {
      setActiveQuizId(q.id);
      setTitle(q.title);
      setDescription(q.description || "");
      setQuestions(cloneQuestions(q.questions));
      setStarter(q.starter || "random");
      setScoringMode(q.scoringMode || "mystery");
      setFixedPoints(q.fixedPoints || 1);
      setWrongMode(q.wrongMode || "keep");
      setEditIndex(0);
      setScreen(next);
    },
    newQuiz = () => {
      const q = {
        ...defaultQuiz(),
        title: "Untitled Quiz",
        description: "",
        questions: [blankQuestion(), blankQuestion()],
      };
      setLibrary((a) => [q, ...a]);
      loadQuiz(q, "details");
    };
  const duplicateQuiz = (q) =>
    setLibrary((a) => [
      {
        ...q,
        id: uid("quiz"),
        title: `${q.title || "Untitled Quiz"} (copy)`,
        questions: q.questions.map((x) => ({
          ...x,
          id: uid("q"),
          choices: [...x.choices],
        })),
        editedAt: new Date().toISOString(),
      },
      ...a,
    ]);
  const confirmDelete = () => {
      if (!deleteTarget) return;
      const deleted = deleteTarget;
      setLibrary((items) => {
        const index = items.findIndex((x) => x.id === deleted.id);
        setLastDeleted({ quiz: deleted, index: index < 0 ? 0 : index });
        return items.filter((x) => x.id !== deleted.id);
      });
      setDeleteTarget(null);
    },
    undoLastDeletion = () => {
      if (!lastDeleted) return;
      setLibrary((items) => {
        const next = [...items];
        next.splice(
          Math.min(lastDeleted.index, next.length),
          0,
          lastDeleted.quiz,
        );
        return next;
      });
      setLastDeleted(null);
    };
  const download = async (data, name) => {
    const json = JSON.stringify(data, null, 2);
    if (window.__TAURI_INTERNALS__) {
      const filePath = await save({
        defaultPath: name,
        filters: [{ name: "QuizSpark JSON", extensions: ["json"] }],
      });
      if (!filePath) return false;
      await writeTextFile(filePath, json);
      return true;
    }
    const blob = new Blob([json], { type: "application/json" }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  };
  const exportQuiz = async (q) => {
    try {
      const incompleteCount = q.questions.filter(
          (question) => problems(question).length,
        ).length,
        didSave = await download(
          {
            format: "quiz-show",
            version: 2,
            status: incompleteCount ? "draft" : "complete",
            exportedAt: new Date().toISOString(),
            quiz: {
              title: q.title || "Untitled Quiz",
              description: q.description || "",
              questions: q.questions.map(
                ({
                  text,
                  choices,
                  correctChoiceIndex,
                  category,
                  explanation,
                }) => ({
                  text: text || "",
                  choices: Array.from(
                    { length: 4 },
                    (_, i) => choices?.[i] || "",
                  ),
                  correctChoiceIndex: Number.isInteger(correctChoiceIndex)
                    ? correctChoiceIndex
                    : null,
                  category: category || "",
                  explanation: explanation || "",
                }),
              ),
              starter: q.starter,
              scoringMode: q.scoringMode,
              fixedPoints: q.fixedPoints,
              wrongMode: q.wrongMode,
            },
          },
          `${(q.title || "quiz").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.quiz.json`,
        );
      if (didSave)
        setNotice({
          ok: true,
          text: incompleteCount
            ? `Draft saved with ${incompleteCount} incomplete ${incompleteCount === 1 ? "question" : "questions"} preserved.`
            : "Quiz saved successfully.",
        });
    } catch (error) {
      setNotice({
        ok: false,
        text: `Quiz could not be saved: ${error?.message || "Unknown error"}`,
      });
    }
  };
  const exportLibrary = async () => {
    try {
      const didSave = await download(
        {
          format: "quiz-show-library",
          version: 1,
          exportedAt: new Date().toISOString(),
          quizzes: library,
        },
        `quiz-show-library-backup-${new Date().toISOString().slice(0, 10)}.json`,
      );
      if (didSave) {
        setNotice({
          ok: true,
          text: `Backup saved successfully for ${library.length} quizzes.`,
        });
      }
    } catch (error) {
      console.error("Library backup failed:", error);
      setNotice({
        ok: false,
        text: `Backup could not be saved: ${error?.message || "Unknown error"}`,
      });
    }
  };
  const validateQuestion = (x, label) => {
    if (!x || typeof x !== "object") throw new Error(`${label} is invalid.`);
    const rawChoices = Array.isArray(x.choices) ? x.choices : [];
    if (rawChoices.length > 4 || rawChoices.some((a) => typeof a !== "string"))
      throw new Error(`${label} has an invalid answer structure.`);
    const choices = Array.from({ length: 4 }, (_, i) => rawChoices[i] || "");
    const correctChoiceIndex =
      Number.isInteger(x.correctChoiceIndex) &&
      x.correctChoiceIndex >= 0 &&
      x.correctChoiceIndex <= 3
        ? x.correctChoiceIndex
        : null;
    return {
      id: typeof x.id === "string" && x.id ? x.id : uid("q"),
      text: typeof x.text === "string" ? x.text : "",
      choices,
      correctChoiceIndex,
      category: typeof x.category === "string" ? x.category : "",
      explanation: typeof x.explanation === "string" ? x.explanation : "",
    };
  };
  const normalizeQuiz = (q, label = "Quiz") => {
    if (!q || typeof q !== "object" || !Array.isArray(q.questions))
      throw new Error(`${label} has an invalid quiz structure.`);
    const questions = q.questions.map((x, i) =>
      validateQuestion(x, `${label}, question ${i + 1}`),
    );
    while (questions.length < 2) questions.push(blankQuestion());
    return {
      id: typeof q.id === "string" && q.id ? q.id : uid("quiz"),
      title:
        typeof q.title === "string" && q.title.trim()
          ? q.title.trim()
          : "Untitled Quiz",
      description: typeof q.description === "string" ? q.description : "",
      questions,
      starter: ["blue", "red", "random"].includes(q.starter)
        ? q.starter
        : "random",
      scoringMode: ["standard", "mystery"].includes(q.scoringMode)
        ? q.scoringMode
        : "mystery",
      fixedPoints:
        Number.isInteger(q.fixedPoints) && q.fixedPoints > 0
          ? q.fixedPoints
          : 1,
      wrongMode: ["one", "keep"].includes(q.wrongMode) ? q.wrongMode : "keep",
      editedAt:
        typeof q.editedAt === "string" ? q.editedAt : new Date().toISOString(),
    };
  };
  const importQuiz = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (data?.format !== "quiz-show" || ![1, 2].includes(data?.version))
          throw new Error("Unsupported Quiz Show file.");
        const imported = normalizeQuiz(data.quiz);
        const base = imported.title;
        let name = base,
          n = 1;
        while (
          library.some((q) => q.title.toLowerCase() === name.toLowerCase())
        )
          name = `${base} (imported${n++ === 1 ? "" : ` ${n - 1}`})`;
        const importedCopy = {
            ...imported,
            id: uid("quiz"),
            title: name,
            questions: imported.questions.map((q) => ({ ...q, id: uid("q") })),
          },
          incompleteCount = importedCopy.questions.filter(
            (q) => problems(q).length,
          ).length;
        setLibrary((a) => [importedCopy, ...a]);
        setNotice({
          ok: true,
          text: incompleteCount
            ? `Imported draft “${name}”. ${incompleteCount} incomplete ${incompleteCount === 1 ? "question was" : "questions were"} preserved. Complete them before playing.`
            : `Imported “${name}”.`,
        });
      } catch (error) {
        setNotice({ ok: false, text: error.message });
      }
    },
    restoreLibrary = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (
          data?.format !== "quiz-show-library" ||
          data?.version !== 1 ||
          !Array.isArray(data.quizzes)
        )
          throw new Error("Unsupported library backup.");
        const restored = data.quizzes.map((q, i) =>
          normalizeQuiz(q, `Quiz ${i + 1}`),
        );
        setLibrary(restored);
        setLastDeleted(null);
        setNotice({ ok: true, text: `Restored ${restored.length} quizzes.` });
      } catch (error) {
        setNotice({ ok: false, text: error.message });
      }
    };
  useEffect(() => {
    if (!ready || !activeQuizId) return;
    setSaved(false);
    const t = setTimeout(() => {
      setLibrary((a) =>
        a.map((q) =>
          q.id === activeQuizId
            ? {
                ...q,
                title,
                description,
                questions: cloneQuestions(questions),
                starter,
                scoringMode,
                fixedPoints,
                wrongMode,
                editedAt: new Date().toISOString(),
              }
            : q,
        ),
      );
      setSaved(true);
    }, 600);
    return () => clearTimeout(t);
  }, [
    title,
    description,
    questions,
    starter,
    scoringMode,
    fixedPoints,
    wrongMode,
    activeQuizId,
    ready,
  ]);
  const visibleLibrary = useMemo(() => {
    const term = search.trim().toLowerCase();
    return library
      .filter(
        (q) =>
          !term ||
          `${q.title} ${q.description || ""}`.toLowerCase().includes(term),
      )
      .sort((a, b) =>
        sort === "name-asc"
          ? a.title.localeCompare(b.title)
          : sort === "name-desc"
            ? b.title.localeCompare(a.title)
            : sort === "questions-desc"
              ? b.questions.length - a.questions.length
              : sort === "questions-asc"
                ? a.questions.length - b.questions.length
                : sort === "edited-asc"
                  ? new Date(a.editedAt) - new Date(b.editedAt)
                  : new Date(b.editedAt) - new Date(a.editedAt),
      );
  }, [library, search, sort]);
  const validations = useMemo(() => questions.map(problems), [questions]),
    complete = validations.filter((x) => !x.length).length,
    quizReady = Boolean(
      title.trim() && questions.length >= 2 && complete === questions.length,
    ),
    question = questions[questionIndex],
    edited = questions[editIndex],
    finalQuestion = questionIndex === questions.length - 1,
    winner =
      teams.blue.score === teams.red.score
        ? null
        : teams.blue.score > teams.red.score
          ? teams.blue
          : teams.red,
    maximum = Math.max(
      1,
      teams.blue.score,
      teams.red.score,
      scoringMode === "standard"
        ? questions.length * fixedPoints
        : questions.length * 6,
    ),
    availableScores = scoringMode === "mystery" ? [1, 2, 3, 4, 5, 6] : [],
 displayScores = finalQuestion && scoringMode === "mystery" && Object.keys(finaleTileValues).length === 2
 ? Object.values(finaleTileValues).sort((a, b) => a - b)
 : availableScores;
  const bankCategories = useMemo(
      () => [
        "all",
        ...Array.from(
          new Set(questionBank.map((q) => q.category).filter(Boolean)),
        ).sort((a, b) => a.localeCompare(b)),
      ],
      [questionBank],
    ),
    filteredBank = useMemo(() => {
      const term = bankSearch.trim().toLowerCase(),
        filtered = questionBank.filter(
          (q) =>
            (bankCategory === "all" || q.category === bankCategory) &&
            (!term ||
              `${q.text} ${q.category} ${q.explanation}`
                .toLowerCase()
                .includes(term)),
        );
      return [...filtered].sort((a, b) =>
        bankSort === "oldest"
          ? new Date(a.savedAt || 0) - new Date(b.savedAt || 0)
          : bankSort === "wording"
            ? (a.text || "").localeCompare(b.text || "")
            : bankSort === "category"
              ? (a.category || "").localeCompare(b.category || "") ||
                (a.text || "").localeCompare(b.text || "")
              : new Date(b.savedAt || 0) - new Date(a.savedAt || 0),
      );
    }, [questionBank, bankSearch, bankCategory, bankSort]);
  const saveCurrentToBank = () => {
    if (!edited || problems(edited).length)
      return setNotice({
        ok: false,
        text: "Complete this question before saving it to the bank.",
      });
    if (isLikelyDuplicate(questionBank, edited))
      return setNotice({
        ok: false,
        text: "A question with the same wording is already in the question bank.",
      });
    const next = [makeBankItem(edited), ...questionBank];
    setQuestionBank(next);
    saveQuestionBank(next);
    setNotice({
      ok: true,
      text: "Question saved to the reusable question bank.",
    });
  };
  const addBankQuestionToQuiz = (item) => {
    const copy = { ...item, id: uid("q"), choices: [...item.choices] };
    delete copy.savedAt;
    setQuestions((list) => [...list, copy]);
    setEditIndex(questions.length);
    setBankOpen(false);
    setNotice({
      ok: true,
      text: "Question copied from the bank into this quiz.",
    });
  };
  const requestDeleteBankQuestion = (item) => setBankDeleteTarget(item);
  const confirmDeleteBankQuestion = () => {
    if (!bankDeleteTarget) return;
    const index = questionBank.findIndex((q) => q.id === bankDeleteTarget.id);
    const deleted = {
      index: index < 0 ? 0 : index,
      question: { ...bankDeleteTarget, choices: [...bankDeleteTarget.choices] },
    };
    const next = questionBank.filter((q) => q.id !== bankDeleteTarget.id);
    setQuestionBank(next);
    saveQuestionBank(next);
    setLastDeletedBankQuestion(deleted);
    setBankDeleteTarget(null);
  };
  const undoDeleteBankQuestion = () => {
    if (!lastDeletedBankQuestion) return;
    const next = [...questionBank];
    const index = Math.min(lastDeletedBankQuestion.index, next.length);
    next.splice(index, 0, {
      ...lastDeletedBankQuestion.question,
      choices: [...lastDeletedBankQuestion.question.choices],
    });
    setQuestionBank(next);
    saveQuestionBank(next);
    setLastDeletedBankQuestion(null);
  };
  const beginEditBankQuestion = (item) =>
    setBankEditItem({ ...item, choices: [...item.choices] });
  const updateBankEditChoice = (index, value) =>
    setBankEditItem((item) => {
      const choices = [...item.choices];
      choices[index] = value;
      return { ...item, choices };
    });
  const saveEditedBankQuestion = () => {
    if (!bankEditItem) return;
    const validation = problems(bankEditItem);
    if (validation.length)
      return setNotice({
        ok: false,
        text: `Banked question cannot be saved: ${validation[0]}.`,
      });
    if (
      questionBank.some(
        (item) =>
          item.id !== bankEditItem.id &&
          item.text.trim().toLowerCase().replace(/\s+/g, " ") ===
            bankEditItem.text.trim().toLowerCase().replace(/\s+/g, " "),
      )
    )
      return setNotice({
        ok: false,
        text: "Another banked question already uses the same wording.",
      });
    const updated = {
      ...bankEditItem,
      text: bankEditItem.text.trim(),
      choices: bankEditItem.choices.map((choice) => choice.trim()),
      category: (bankEditItem.category || "").trim(),
      explanation: (bankEditItem.explanation || "").trim(),
      editedAt: new Date().toISOString(),
    };
    const next = questionBank.map((item) =>
      item.id === updated.id ? updated : item,
    );
    setQuestionBank(next);
    saveQuestionBank(next);
    setBankEditItem(null);
    setNotice({ ok: true, text: "Banked question updated successfully." });
  };
  const exportQuestionBank = async () => {
    try {
      const payload = {
        format: "quiz-show-question-bank",
        version: 1,
        exportedAt: new Date().toISOString(),
        questions: questionBank,
      };
      const json = JSON.stringify(payload, null, 2),
        filename = `quiz-show-question-bank-backup-${new Date().toISOString().slice(0, 10)}.json`;
      if (window.__TAURI_INTERNALS__) {
        const filePath = await save({
          defaultPath: filename,
          filters: [{ name: "QuizSpark Question Bank", extensions: ["json"] }],
        });
        if (!filePath) return;
        await writeTextFile(filePath, json);
      } else {
        const blob = new Blob([json], { type: "application/json" }),
          url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setNotice({
        ok: true,
        text: `Question bank backup saved successfully for ${questionBank.length} questions.`,
      });
    } catch (error) {
      console.error("Question bank backup failed:", error);
      setNotice({
        ok: false,
        text: `Question bank backup could not be saved: ${error?.message || "Unknown error"}`,
      });
    }
  };
  const chooseQuestionBankBackup = async () => {
    if (window.__TAURI_INTERNALS__) {
      const selected = await open({
        multiple: false,
        filters: [{ name: "QuizSpark Question Bank", extensions: ["json"] }],
      });
      if (!selected) return null;
      return await readTextFile(selected);
    }
    return await new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        try {
          resolve(await file.text());
        } catch (error) {
          reject(error);
        }
      };
      input.click();
    });
  };
  const validateQuestionBankBackup = (data) => {
    if (
      data?.format !== "quiz-show-question-bank" ||
      data?.version !== 1 ||
      !Array.isArray(data.questions)
    )
      throw new Error(
        "This is not a supported QuizSpark question-bank backup.",
      );
    const seen = new Set();
    return data.questions.map((item, index) => {
      if (!item || typeof item.text !== "string" || !item.text.trim())
        throw new Error(`Banked question ${index + 1} has no wording.`);
      if (
        !Array.isArray(item.choices) ||
        item.choices.length !== 4 ||
        item.choices.some(
          (choice) => typeof choice !== "string" || !choice.trim(),
        )
      )
        throw new Error(
          `Banked question ${index + 1} must contain four completed answers.`,
        );
      if (
        !Number.isInteger(item.correctChoiceIndex) ||
        item.correctChoiceIndex < 0 ||
        item.correctChoiceIndex > 3
      )
        throw new Error(
          `Banked question ${index + 1} has an invalid correct answer.`,
        );
      const answers = item.choices.map((choice) => choice.trim().toLowerCase());
      if (new Set(answers).size !== 4)
        throw new Error(
          `Banked question ${index + 1} contains duplicate answers.`,
        );
      const wording = item.text.trim().toLowerCase().replace(/\s+/g, " ");
      if (seen.has(wording))
        throw new Error(
          `The backup contains duplicate wording at question ${index + 1}.`,
        );
      seen.add(wording);
      return {
        id: `bank-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
        text: item.text.trim(),
        choices: item.choices.map((choice) => choice.trim()),
        correctChoiceIndex: item.correctChoiceIndex,
        category: typeof item.category === "string" ? item.category.trim() : "",
        explanation:
          typeof item.explanation === "string" ? item.explanation.trim() : "",
        savedAt:
          typeof item.savedAt === "string"
            ? item.savedAt
            : new Date().toISOString(),
      };
    });
  };
  const restoreQuestionBank = async () => {
    try {
      const raw = await chooseQuestionBankBackup();
      if (!raw) return;
      const restored = validateQuestionBankBackup(JSON.parse(raw));
      if (
        !window.confirm(
          `Replace the current question bank with ${restored.length} restored questions?`,
        )
      )
        return;
      setQuestionBank(restored);
      saveQuestionBank(restored);
      setBankSearch("");
      setBankCategory("all");
      setNotice({
        ok: true,
        text: `Restored ${restored.length} questions to the reusable question bank.`,
      });
    } catch (error) {
      console.error("Question bank restore failed:", error);
      setNotice({
        ok: false,
        text:
          error instanceof SyntaxError
            ? "The selected question-bank backup is not valid JSON."
            : error.message || "The question bank could not be restored.",
      });
    }
  };
  const moveQuestion = (fromId, toId) => {
 const from = questions.findIndex((q) => q.id === fromId);
 const to = questions.findIndex((q) => q.id === toId);
 if (from < 0 || to < 0 || from === to) return;
 const selectedId = questions[editIndex]?.id;
 const next = [...questions];
 const [moved] = next.splice(from, 1);
 next.splice(to, 0, moved);
 setQuestions(next);
 setEditIndex(next.findIndex((q) => q.id === selectedId));
 setDragOverQuestionId(null);
 draggedQuestionIdRef.current = null;
 };
 const updateQuestion = (i, p) =>
      setQuestions((a) => a.map((q, n) => (n === i ? { ...q, ...p } : q))),
    updateChoice = (i, v) => {
      const choices = [...edited.choices];
      choices[i] = v;
      updateQuestion(editIndex, { choices });
    },
    addQuestion = () => {
      setQuestions((a) => [...a, blankQuestion()]);
      setEditIndex(questions.length);
    },
    duplicateQuestion = (i) => {
      const q = questions[i],
        copy = {
          ...q,
          id: uid("q"),
          text: q.text ? `${q.text} (copy)` : "",
          choices: [...q.choices],
        };
      setQuestions((a) => [...a.slice(0, i + 1), copy, ...a.slice(i + 1)]);
      setEditIndex(i + 1);
    },
    requestDeleteQuestion = (i) => {
      setQuestionDeleteTarget({ index: i, question: questions[i] });
    },
    confirmDeleteQuestion = () => {
      if (!questionDeleteTarget) return;
      const deleted = {
        index: questionDeleteTarget.index,
        question: {
          ...questionDeleteTarget.question,
          choices: [...questionDeleteTarget.question.choices],
        },
      };
      const next = questions.filter((_, n) => n !== deleted.index);
      setQuestions(next);
      setEditIndex(next.length ? Math.min(deleted.index, next.length - 1) : 0);
      setLastDeletedQuestion(deleted);
      setQuestionDeleteTarget(null);
    },
    undoDeleteQuestion = () => {
      if (!lastDeletedQuestion) return;
      setQuestions((items) => {
        const next = [...items];
        const index = Math.min(lastDeletedQuestion.index, next.length);
        next.splice(index, 0, {
          ...lastDeletedQuestion.question,
          choices: [...lastDeletedQuestion.question.choices],
        });
        return next;
      });
      setEditIndex(Math.min(lastDeletedQuestion.index, questions.length));
      setLastDeletedQuestion(null);
    };
  const clearGameTimers = () => {
    gameTimersRef.current.forEach((timer) => clearTimeout(timer));
    gameTimersRef.current = [];
  };

  const scheduleGameTimeout = (callback, delay) => {
    const timer = setTimeout(() => {
      gameTimersRef.current = gameTimersRef.current.filter(
        (item) => item !== timer,
      );
      callback();
    }, delay);
    gameTimersRef.current.push(timer);
    return timer;
  };

  const captureGameSnapshot = (overrides = {}) => ({
    screen,
    teams: {
      blue: { ...teams.blue },
      red: { ...teams.red },
    },
    activeTeam,
    questionIndex,
    selectedAnswer,
    phase,
    wrongChoices: [...wrongChoices],
    wrongFlash,
    tiles: tiles.map((tile) => ({ ...tile })),
    finaleTileValues: { ...finaleTileValues },
    selectedTileId,
    tilePhase,
    pointsWon,
    celebratingTeam,
    readyForNext,
    scoreBag: [...scoreBagRef.current],
    ...overrides,
  });

  const pushGameSnapshot = () => {
    const snapshot = captureGameSnapshot();
    setHistory((items) => [...items, snapshot]);
  };

  const restoreGameSnapshot = (snapshot) => {
    clearGameTimers();
    setScreen(snapshot.screen === "results" ? "play" : snapshot.screen);
    setTeams({
      blue: { ...snapshot.teams.blue },
      red: { ...snapshot.teams.red },
    });
    setActiveTeam(snapshot.activeTeam);
    setQuestionIndex(snapshot.questionIndex);
    setSelectedAnswer(snapshot.selectedAnswer);
    setPhase(snapshot.phase);
    setWrongChoices([...snapshot.wrongChoices]);
    setWrongFlash(snapshot.wrongFlash);
    setTiles(snapshot.tiles.map((tile) => ({ ...tile })));
    setFinaleTileValues({ ...snapshot.finaleTileValues });
    setSelectedTileId(snapshot.selectedTileId);
    setTilePhase(snapshot.tilePhase);
    setPointsWon(snapshot.pointsWon);
    setCelebratingTeam(snapshot.celebratingTeam);
    setReadyForNext(snapshot.readyForNext);
    scoreBagRef.current = [...snapshot.scoreBag];
  };

  const selectAnswer = (index) => {
    if (
      phase !== "answering" ||
      wrongFlash !== null ||
      wrongChoices.includes(index) ||
      selectedAnswer === index
    )
      return;
    pushGameSnapshot();
    setSelectedAnswer(index);
  };

  const resetTurn = () => {
      setSelectedAnswer(null);
      setPhase("answering");
      setWrongChoices([]);
      setWrongFlash(null);
      setSelectedTileId(null);
      setTilePhase("idle");
      setPointsWon(null);
      setCelebratingTeam(null);
      setReadyForNext(false);
    },
    startGame = () => {
      setTeams((a) => ({
        blue: { ...a.blue, score: 0 },
        red: { ...a.red, score: 0 },
      }));
      setActiveTeam(
        starter === "random" ? (Math.random() < 0.5 ? "blue" : "red") : starter,
      );
      setQuestionIndex(0);
      setTiles(makeTiles(questions.length));
      setFinaleTileValues({});
      scoreBagRef.current = shuffle([1, 2, 3, 4, 5, 6]);
      clearGameTimers();
      setHistory([]);
      setPaused(false);
      resetTurn();
      setGameSuspended(false);
      setScreen("play");
    };
  const awardPoints = (points, tileId = null, beforeScoreSnapshot = null) => {
      const snapshot = beforeScoreSnapshot || captureGameSnapshot();
      setHistory((items) => {
        const previous = items.at(-1);
        const sameVisibleState =
          previous &&
          previous.questionIndex === snapshot.questionIndex &&
          previous.activeTeam === snapshot.activeTeam &&
          previous.phase === snapshot.phase &&
          previous.selectedAnswer === snapshot.selectedAnswer &&
          previous.selectedTileId === snapshot.selectedTileId &&
          previous.tilePhase === snapshot.tilePhase &&
          previous.teams.blue.score === snapshot.teams.blue.score &&
          previous.teams.red.score === snapshot.teams.red.score;
        return sameVisibleState ? items : [...items, snapshot];
      });
      const id = activeTeam;
      setPointsWon(points);
      setCelebratingTeam(id);
      scheduleGameTimeout(() => {
        playScoringSound();
        setTeams((a) => ({
          ...a,
          [id]: { ...a[id], score: a[id].score + points },
        }));
      }, TIMES.score);
      scheduleGameTimeout(() => {
        setCelebratingTeam(null);
        setReadyForNext(true);
      }, TIMES.finish);
      if (finalQuestion)
        scheduleGameTimeout(() => setScreen("results"), TIMES.score + 5000);
    },
    checkAnswer = () => {
      if (
        paused ||
        selectedAnswer === null ||
        phase !== "answering" ||
        wrongFlash !== null
      )
        return;
      pushGameSnapshot();
      const correct = selectedAnswer === question.correctChoiceIndex;
      if (!correct) playIncorrectSound();
      else playCorrectSound();
      if (!correct && wrongMode === "keep") {
        const wrong = selectedAnswer;
        setWrongFlash(wrong);
        return scheduleGameTimeout(() => {
          setWrongChoices((a) => [...a, wrong]);
          setWrongFlash(null);
          setSelectedAnswer(null);
        }, TIMES.wrong);
      }
      if (!correct) {
        setPhase("incorrect");
        return setReadyForNext(true);
      }
      setPhase("correct");
      scheduleGameTimeout(
        () =>
          scoringMode === "mystery"
            ? setPhase("tiles")
            : (setPhase("scoring"),
              awardPoints(
                1,
                null,
                captureGameSnapshot({
                  phase: "correct",
                  readyForNext: false,
                  pointsWon: null,
                  celebratingTeam: null,
                }),
              )),
        TIMES.correct,
      );
    };
  const chooseBalancedOrdinaryScore = () => {
    const otherTeam = activeTeam === "blue" ? "red" : "blue";
    const scoreDifference = teams[activeTeam].score - teams[otherTeam].score;
    const allScores = [1, 2, 3, 4, 5, 6];
    const isPenultimate = questionIndex === questions.length - 2;

    const allowedScores = allScores.filter((score) => {
      const newDifference = scoreDifference + score;
      if (isPenultimate) {
        return newDifference >= 2 && newDifference <= 5;
      }
      return Math.abs(newDifference) <= 4;
    });

    let bag = scoreBagRef.current;
    let chosenIndex = bag.findIndex((score) => allowedScores.includes(score));

    if (chosenIndex < 0) {
      bag = shuffle(allScores);
      chosenIndex = bag.findIndex((score) => allowedScores.includes(score));
    }

    const fallback =
      allowedScores[Math.floor(Math.random() * allowedScores.length)] ?? 1;
    const chosenScore = chosenIndex >= 0 ? bag[chosenIndex] : fallback;

    if (chosenIndex >= 0) {
      scoreBagRef.current = [
        ...bag.slice(0, chosenIndex),
        ...bag.slice(chosenIndex + 1),
      ];
    }
    return chosenScore;
  };

  const chooseTile = (tile) => {
      if (tile.used || selectedTileId || tilePhase !== "idle") return;
      pushGameSnapshot();
      const points =
        finalQuestion && Number.isFinite(finaleTileValues[tile.id])
          ? finaleTileValues[tile.id]
          : chooseBalancedOrdinaryScore();
      playTileRevealSound();
      setSelectedTileId(tile.id);
      setTilePhase("letter");
      setTiles((a) =>
        a.map((t) =>
          t.id === tile.id ? { ...t, used: true, revealedPoints: points } : t,
        ),
      );
      scheduleGameTimeout(() => setTilePhase("points"), TIMES.letter);
      scheduleGameTimeout(() => {
        setTilePhase("scoring");
        setPhase("scoring");
        const revealedTiles = tiles.map((item) =>
          item.id === tile.id
            ? { ...item, used: true, revealedPoints: points }
            : { ...item },
        );
        awardPoints(
          points,
          tile.id,
          captureGameSnapshot({
            phase: "tiles",
            selectedTileId: tile.id,
            tilePhase: "points",
            tiles: revealedTiles,
            pointsWon: null,
            celebratingTeam: null,
            readyForNext: false,
          }),
        );
      }, TIMES.letter + TIMES.points);
    },
    nextQuestion = () => {
      if (!readyForNext) return;
      pushGameSnapshot();
      if (finalQuestion) return setScreen("results");

      const next = questionIndex + 1;
      const nextTeam = activeTeam === "blue" ? "red" : "blue";

      if (
        next === questions.length - 1 &&
        scoringMode === "mystery" &&
        wrongMode === "keep"
      ) {
        const leader = activeTeam;
        const deficit = teams[leader].score - teams[nextTeam].score;

        if (deficit < 2 || deficit > 5) {
          console.error("Unexpected finale deficit:", deficit);
        }

        const safeDeficit = Math.max(2, Math.min(5, deficit));
        const losingValues = [1, 2, 3, 4, 5, 6].filter(
          (value) => value < safeDeficit,
        );
        const winningValues = [1, 2, 3, 4, 5, 6].filter(
          (value) => value > safeDeficit,
        );
        const losingValue =
          losingValues[Math.floor(Math.random() * losingValues.length)];
        const winningValue =
          winningValues[Math.floor(Math.random() * winningValues.length)];
        const hiddenValues = shuffle([losingValue, winningValue]);
        const available = tiles.filter((tile) => !tile.used);
        const mapping = {};

        available.forEach((tile, index) => {
          mapping[tile.id] = hiddenValues[index];
        });
        setFinaleTileValues(mapping);
      }

      setActiveTeam(nextTeam);
      setQuestionIndex(next);
      resetTurn();
    },
    undo = () => {
      const snapshot = history.at(-1);
      if (!snapshot) return;
      restoreGameSnapshot(snapshot);
      setHistory((items) => items.slice(0, -1));
    };
  useEffect(() => {
    const f = (e) => {
      if (screen !== "play" || e.repeat) return;
      const k = String(e.key || "").toUpperCase();
      if (k === " ") {
        e.preventDefault();
        setPaused((v) => !v);
        return;
      }
      if (paused) return;
      if (phase === "tiles" && tilePhase === "idle") {
        const t = tiles.find((x) => x.label === k && !x.used);
        if (t) return chooseTile(t);
      }
      if (k === "U" || k === "BACKSPACE") {
        e.preventDefault();
        undo();
        return;
      }
      if (phase === "answering") {
        const i = /^[A-D]$/.test(k)
          ? k.charCodeAt(0) - 65
          : /^[1-4]$/.test(k)
            ? Number(k) - 1
            : null;
        if (i !== null) selectAnswer(i);
      }
      if (k === "ENTER") {
        e.preventDefault();
        phase === "answering" ? checkAnswer() : readyForNext && nextQuestion();
      }
    };
    document.addEventListener("keydown", f, true);
    return () => document.removeEventListener("keydown", f, true);
  });
  const openSettingsFrom = (returnScreen = screen) => {
    if (returnScreen === "play") {
      setPaused(true);
      setGameSuspended(true);
    }
    setSettingsReturnScreen(returnScreen);
    setSettingsTab("settings");
    setSettingsOpen(true);
    if (returnScreen !== "library") setScreen("library");
  };

  const closeGlobalSettings = () => {
    setSettingsOpen(false);
    if (settingsReturnScreen !== "library") {
      setScreen(settingsReturnScreen);
    }
  };

  const globalSettingsCog = (
    <button
      type="button"
      onClick={() => openSettingsFrom(screen)}
      data-role="settings-cog-inline"
      className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/15 bg-slate-900/90 text-cyan-200 shadow-lg transition hover:border-cyan-300/60 hover:bg-cyan-300/10 focus:outline-none focus:ring-4 focus:ring-cyan-300/20"
      aria-label="Open Settings and About"
      title="Settings and About"
    >
      <Settings className="h-6 w-6" />
    </button>
  );

  if (screen === "welcome")
    return (
      <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#071a3a] p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(14,165,233,.18),transparent_58%)]" />
        <motion.img
          src="/quizspark-logo.png"
          alt="QuizSpark"
          initial={{ scale: 0.08, opacity: 0, filter: "blur(18px)" }}
          animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
          transition={{ delay: 1, duration: 3, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-4xl select-none drop-shadow-[0_0_42px_rgba(56,189,248,.28)]"
        />
      </main>
    );
  if (screen === "library")
    return (
      <Shell wide>
        <div className="flex items-start justify-between gap-4">
          <Header
            title="Quiz library"
            subtitle="Create, find, sort, edit, import, export or play any saved quiz."
          />
          <button
            type="button"
            onClick={() => openSettingsFrom("library")}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-slate-900/70 text-cyan-200 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 focus:outline-none focus:ring-4 focus:ring-cyan-300/20"
            aria-label="Open Settings and About"
            title="Settings and About"
          >
            <Settings className="h-6 w-6" />
          </button>
        </div>
        <div className="mt-7 grid gap-3 md:grid-cols-[1fr_250px_auto_auto]">
          <input
            className="editbox"
            placeholder="Search quizzes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="editbox"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="edited-desc">Recently edited</option>
            <option value="edited-asc">Least recently edited</option>
            <option value="name-asc">Name: A to Z</option>
            <option value="name-desc">Name: Z to A</option>
            <option value="questions-desc">Most questions</option>
            <option value="questions-asc">Fewest questions</option>
          </select>
          <Action onClick={() => importRef.current?.click()}>
            <Upload className="mr-2 h-4" />
            Import quiz
          </Action>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            onChange={importQuiz}
            className="hidden"
          />
          <Primary onClick={newQuiz}>
            <Plus className="mr-2" />
            Create new quiz
          </Primary>
        </div>
        {notice && (
          <Notice ok={notice.ok} onClose={() => setNotice(null)}>
            {notice.text}
          </Notice>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-cyan-300/15 bg-slate-900/60 p-4">
          <span className="mr-auto font-black text-cyan-200">
            Library backup and restore
          </span>
          <Action onClick={exportLibrary}>
            <Download className="mr-2 h-4" />
            Back up library
          </Action>
          <Action onClick={() => restoreRef.current?.click()}>
            <Upload className="mr-2 h-4" />
            Restore library
          </Action>
          <input
            ref={restoreRef}
            type="file"
            accept=".json,application/json"
            onChange={restoreLibrary}
            className="hidden"
          />
        </div>
        <div className="mt-4 flex items-center justify-between">
          <p className="text-slate-400">
            {visibleLibrary.length} of {library.length} quizzes
          </p>
          {lastDeleted && (
            <Button
              onClick={undoLastDeletion}
              variant="outline"
              className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
            >
              <Undo2 className="mr-2 h-4" />
              Undo delete: {lastDeleted.quiz.title}
            </Button>
          )}
        </div>
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visibleLibrary.map((q) => (
            <Card
              key={q.id}
              className="border-white/10 bg-slate-900/85 text-white"
            >
              <CardContent className="p-6">
                <p className="text-xs font-black uppercase text-cyan-300">
                  Saved quiz
                </p>
                <h2 className="mt-2 text-2xl font-black">{q.title}</h2>
                <p className="mt-2 min-h-12 text-slate-400">
                  {q.description || "No description yet."}
                </p>
                <div className="mt-5 flex justify-between text-sm font-bold">
                  <span>{q.questions.length} questions</span>
                  <span>{fmt(q.editedAt)}</span>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <Action onClick={() => loadQuiz(q, "details")}>
                    <Pencil className="mr-2 h-4" />
                    Edit quiz
                  </Action>
                  <Button
                    disabled={
                      !q.title?.trim() ||
                      q.questions.length < 2 ||
                      q.questions.some((x) => problems(x).length)
                    }
                    onClick={() => loadQuiz(q, "setup")}
                    className={`bg-emerald-300 font-black text-slate-950 ${H}`}
                  >
                    <Play className="mr-2 h-4" />
                    Play
                  </Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Action onClick={() => duplicateQuiz(q)}>
                    <Copy className="mr-1 h-4" />
                    Duplicate
                  </Action>
                  <Action onClick={() => exportQuiz(q)}>
                    <Download className="mr-1 h-4" />
                    Export
                  </Action>
                  <Button
                    onClick={() => setDeleteTarget(q)}
                    variant="outline"
                    className="border-rose-300/30 text-rose-200"
                  >
                    <Trash2 className="mr-1 h-4" />
                    Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        {deleteTarget && (
          <DeleteDialog
            quiz={deleteTarget}
            cancel={() => setDeleteTarget(null)}
            confirm={confirmDelete}
          />
        )}

        {settingsOpen && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/90 p-5">
            <div
              className="w-full max-w-3xl overflow-hidden rounded-3xl border border-cyan-300/25 bg-slate-900 shadow-[0_0_70px_rgba(34,211,238,.12)]"
              role="dialog"
              aria-modal="true"
              aria-labelledby="settings-about-title"
            >
              <div className="flex items-center justify-between gap-4 border-b border-white/10 p-5">
                <div>
                  <p className="text-sm font-black uppercase tracking-widest text-cyan-300">
                    QuizSpark
                  </p>
                  <h2 id="settings-about-title" className="text-3xl font-black">
                    Settings &amp; About
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeGlobalSettings}
                  className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 focus:outline-none focus:ring-4 focus:ring-cyan-300/20"
                  aria-label="Close Settings and About"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex gap-2 border-b border-white/10 px-5 pt-4">
                <button
                  type="button"
                  onClick={() => setSettingsTab("settings")}
                  className={`rounded-t-xl px-5 py-3 font-black transition ${
                    settingsTab === "settings"
                      ? "bg-cyan-300 text-slate-950"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsTab("about")}
                  className={`rounded-t-xl px-5 py-3 font-black transition ${
                    settingsTab === "about"
                      ? "bg-cyan-300 text-slate-950"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  About
                </button>
              </div>

              <div className="min-h-96 p-6">
                {settingsTab === "settings" ? (
                  <div className="space-y-6">
                    <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 className="text-xl font-black text-cyan-200">
                            Audio
                          </h3>
                          <p className="mt-1 text-sm text-slate-400">
                            These are the same sound settings used in Game
                            Setup.
                          </p>
                        </div>
                        <Button
                          type="button"
                          onClick={() => {
                            unlockAudio();
                            const updated = setSoundEnabled(
                              !soundSettings.enabled,
                            );
                            setSoundSettingsState(updated);
                          }}
                          variant="outline"
                          className={`min-w-44 font-black ${
                            soundSettings.enabled
                              ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-300"
                          }`}
                        >
                          {soundSettings.enabled ? (
                            <Volume2 className="mr-2 h-5 w-5" />
                          ) : (
                            <VolumeX className="mr-2 h-5 w-5" />
                          )}
                          {soundSettings.enabled ? "Sound: On" : "Sound: Off"}
                        </Button>
                      </div>
                      <div className="mt-5 grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                        <label
                          htmlFor="settings-volume"
                          className="font-black text-slate-200"
                        >
                          Volume
                        </label>
                        <input
                          id="settings-volume"
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={soundSettings.volume}
                          disabled={!soundSettings.enabled}
                          onChange={(event) => {
                            const updated = setSoundVolume(
                              Number(event.target.value),
                            );
                            setSoundSettingsState(updated);
                          }}
                          className="w-full accent-cyan-300 disabled:opacity-35"
                        />
                        <span className="min-w-14 text-right font-black text-cyan-200">
                          {Math.round(soundSettings.volume * 100)}%
                        </span>
                      </div>
                      <div className="mt-4 flex justify-end">
                        <Button
                          type="button"
                          disabled={
                            !soundSettings.enabled || soundSettings.volume === 0
                          }
                          onClick={() => {
                            unlockAudio();
                            playCorrectSound();
                          }}
                          variant="outline"
                          className={`border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100 ${H}`}
                        >
                          <Play className="mr-2 h-4 w-4" />
                          Test sound
                        </Button>
                      </div>
                    </section>

                    <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                      <h3 className="text-xl font-black text-cyan-200">
                        Display
                      </h3>
                      <p className="mt-1 text-sm text-slate-400">
                        Startup choices are remembered on this computer.
                      </p>
                      <div className="mt-5 space-y-3">
                        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 p-4">
                          <span>
                            <span className="block font-black text-white">
                              Launch maximised on startup
                            </span>
                            <span className="mt-1 block text-sm text-slate-400">
                              Takes effect the next time QuizSpark starts. The
                              window can still be restored, resized or
                              minimised.
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={displaySettings.launchMaximized}
                            onChange={(event) =>
                              updateDisplaySetting(
                                "launchMaximized",
                                event.target.checked,
                              )
                            }
                            className="h-5 w-5 accent-cyan-300"
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 p-4">
                          <span>
                            <span className="block font-black text-white">
                              Show QuizSpark welcome screen
                            </span>
                            <span className="mt-1 block text-sm text-slate-400">
                              This choice takes effect the next time QuizSpark
                              starts.
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={displaySettings.showWelcome}
                            onChange={(event) =>
                              updateDisplaySetting(
                                "showWelcome",
                                event.target.checked,
                              )
                            }
                            className="h-5 w-5 accent-cyan-300"
                          />
                        </label>
                      </div>
                    </section>
                  </div>
                ) : (
                  <div className="grid min-h-80 place-items-center text-center">
                    <div>
                      <img
                        src="/quizspark-logo.png"
                        alt="QuizSpark"
                        className="mx-auto w-full max-w-md"
                      />
                      <p className="mt-5 font-black text-cyan-200">
                        Version 1.0.3
                      </p>
                      <div className="mt-8 space-y-1">
                        <p className="text-sm uppercase tracking-widest text-slate-400">
                          Developed by
                        </p>
                        <p className="text-2xl font-black text-white">
                          Martin Davy
                        </p>
                      </div>
                      <p className="mt-8 text-slate-400">
                        Built with React and Tauri
                      </p>
                      <p className="mt-5 text-sm text-slate-500">
                        © Martin Davy
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Shell>
    );
  const top = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Action
          onClick={() => {
            setNotice(null);
            setScreen("library");
          }}
        >
          <ArrowLeft className="mr-2" />
          Quiz library
        </Action>
        {gameSuspended && (
          <Button
            type="button"
            onClick={() => {
              setPaused(false);
              setScreen("play");
            }}
            className={`bg-emerald-300 font-black text-slate-950 ${H}`}
          >
            <Play className="mr-2 h-4 w-4" />
            Return to game
          </Button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span className="font-bold text-emerald-300">
          {saved ? "Saved" : "Saving…"}
        </span>
        {globalSettingsCog}
      </div>
    </div>
  );
  if (screen === "details")
    return (
      <Shell>
        {top}
        <Header
          title="Quiz details"
          subtitle="Give this quiz a clear title and a short description."
        />
        <Panel>
          <Field label="Quiz title">
            <input
              className="editbox w-full"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Description">
            <textarea
              className="editbox w-full"
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Primary onClick={() => setScreen("editor")}>
            Continue to questions
          </Primary>
        </Panel>
      </Shell>
    );
  if (screen === "editor")
    return (
      <Shell wide>
        {top}
        <Header
          title={`Question editor: ${title || "Untitled quiz"}`}
          subtitle={`${complete} of ${questions.length} questions complete`}
        />
        {notice && (
          <Notice ok={notice.ok} onClose={() => setNotice(null)}>
            {notice.text}
          </Notice>
        )}
        <div className="mt-5 grid gap-5 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-3xl bg-slate-900/80 p-3 lg:sticky lg:top-6 lg:self-start lg:max-h-[75vh] lg:overflow-y-auto">
            <p className="mb-3 text-sm font-bold text-cyan-200">↕ Drag questions to change their order</p>
 {questions.map((q, i) => (
              <button
                key={q.id}
                type="button"
 draggable
 onDragStart={(e) => { draggedQuestionIdRef.current = q.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", q.id); }}
 onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOverQuestionId(q.id); }}
 onDrop={(e) => { e.preventDefault(); const fromId = draggedQuestionIdRef.current || e.dataTransfer.getData("text/plain"); moveQuestion(fromId, q.id); }}
 onDragEnd={() => { draggedQuestionIdRef.current = null; setDragOverQuestionId(null); }}
 onClick={() => setEditIndex(i)}
                className={`mb-2 w-full cursor-grab rounded-xl border p-3 text-left active:cursor-grabbing ${dragOverQuestionId === q.id ? "border-cyan-300 bg-cyan-300/20" : i === editIndex ? "border-cyan-300" : "border-white/10"}`}
              >
                <span className="mr-2 text-xl text-cyan-300" aria-hidden="true">⠿</span> Question {i + 1}
                <p className="truncate font-bold">
                  {q.text || "Untitled question"}
                </p>
              </button>
            ))}
            <Button onClick={addQuestion}>
              <Plus />
              Add question
            </Button>
          </aside>
          <Panel noMargin>
            {edited ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-3xl font-black">
                    Edit question {editIndex + 1}
                  </h2>
                  {lastDeletedQuestion && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={undoDeleteQuestion}
                      className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
                    >
                      <Undo2 className="mr-2 h-4 w-4" />
                      Undo delete: Question {lastDeletedQuestion.index + 1}
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto]">
                  <section className="rounded-2xl border border-cyan-300/15 bg-cyan-300/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-52 flex-1">
                        <p className="font-black text-cyan-200">
                          Question bank
                        </p>
                        <p className="mt-1 text-sm text-slate-300">
                          Save completed questions for reuse, or add a saved
                          question to this quiz.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={saveCurrentToBank}
                          title="Save this completed question for use in other quizzes."
                          className="border-emerald-300/30 bg-emerald-300/10 font-black text-emerald-100"
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          Save to bank
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setBankOpen(true)}
                          title="Browse saved questions and copy one into this quiz."
                          className="border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100"
                        >
                          <BookOpen className="mr-2 h-4 w-4" />
                          Add from bank ({questionBank.length})
                        </Button>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                    <p className="mb-3 font-black text-slate-200">
                      Question actions
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => duplicateQuestion(editIndex)}
                        title="Make a copy of this question directly after it."
                        aria-label="Duplicate question"
                        className="border-white/10 bg-transparent font-black text-white"
                      >
                        <Copy className="mr-2 h-4 w-4" />
                        Duplicate
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => requestDeleteQuestion(editIndex)}
                        title="Remove this question from the current quiz."
                        aria-label="Delete question"
                        className="border-rose-300/30 bg-rose-300/5 font-black text-rose-200"
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </Button>
                    </div>
                  </section>
                </div>
                <textarea
                  className="editbox w-full text-lg font-bold"
                  rows={3}
                  placeholder="Type your question here..."
                  value={edited.text}
                  onChange={(e) =>
                    updateQuestion(editIndex, { text: e.target.value })
                  }
                />
                <p className="text-sm text-slate-400">
                  Enter four possible answers below, then click the letter of the correct answer.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {edited.choices.map((a, i) => (
                    <div
                      key={i}
                      className={`flex rounded-xl border p-3 ${edited.correctChoiceIndex === i ? "border-emerald-300" : "border-white/10"}`}
                    >
                      <button
                        onClick={() =>
                          updateQuestion(editIndex, { correctChoiceIndex: i })
                        }
                        className="mr-3 h-12 w-12 rounded-xl bg-white/10"
                      >
                        {edited.correctChoiceIndex === i ? (
                          <Check />
                        ) : (
                          String.fromCharCode(65 + i)
                        )}
                      </button>
                      <input
                        className="min-w-0 flex-1 bg-transparent"
                        value={a}
                        onChange={(e) => updateChoice(i, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
                <input
                  className="editbox w-full"
                  placeholder="Category"
                  value={edited.category}
                  onChange={(e) =>
                    updateQuestion(editIndex, { category: e.target.value })
                  }
                />
                <input
                  className="editbox w-full"
                  placeholder="Explanation"
                  value={edited.explanation}
                  onChange={(e) =>
                    updateQuestion(editIndex, { explanation: e.target.value })
                  }
                />
                <div>
                  <Primary
                    disabled={!quizReady}
                    onClick={() => setScreen("setup")}
                  >
                    Set up and play
                  </Primary>
                  {!quizReady && (
                    <p className="mt-3 text-sm font-bold text-amber-200">
                      Add at least two complete questions before playing this
                      quiz.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="grid min-h-96 place-items-center text-center">
                <div className="max-w-xl">
                  <BookOpen className="mx-auto h-14 w-14 text-cyan-300" />
                  <h2 className="mt-5 text-3xl font-black">
                    This quiz is an empty draft
                  </h2>
                  <p className="mt-3 text-slate-400">
                    Add a new question or restore the most recently deleted one.
                    You can keep saving and editing this draft, but it cannot be
                    played yet.
                  </p>
                  <div className="mt-7 flex flex-wrap justify-center gap-3">
                    <Primary onClick={addQuestion}>
                      <Plus className="mr-2 h-5 w-5" />
                      Add question
                    </Primary>
                    {lastDeletedQuestion && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={undoDeleteQuestion}
                        className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
                      >
                        <Undo2 className="mr-2 h-4 w-4" />
                        Undo delete
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </Panel>
        </div>
        {questionDeleteTarget && (
          <div className="fixed inset-0 z-[65] grid place-items-center bg-slate-950/90 p-5">
            <div
              className="w-full max-w-lg rounded-3xl border border-rose-300/30 bg-slate-900 p-7 shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-question-title"
            >
              <Trash2 className="h-12 w-12 text-rose-300" />
              <h3
                id="delete-question-title"
                className="mt-4 text-3xl font-black"
              >
                Delete this question?
              </h3>
              <p className="mt-3 text-slate-300">
                You are about to delete Question{" "}
                {questionDeleteTarget.index + 1}
                {questionDeleteTarget.question?.text?.trim() ? (
                  <>
                    :{" "}
                    <strong className="text-white">
                      “{questionDeleteTarget.question.text.trim()}”
                    </strong>
                  </>
                ) : (
                  "."
                )}
              </p>
              <p className="mt-3 text-sm text-slate-400">
                This removes it from the current quiz. Questions already saved
                in the Question Bank are not affected.
              </p>
              <div className="mt-7 grid grid-cols-2 gap-3">
                <Action onClick={() => setQuestionDeleteTarget(null)}>
                  Cancel
                </Action>
                <Button
                  type="button"
                  onClick={confirmDeleteQuestion}
                  className="bg-rose-400 font-black text-slate-950 hover:bg-rose-300"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete question
                </Button>
              </div>
            </div>
          </div>
        )}
        {bankOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 p-5">
            <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-cyan-300/25 bg-slate-900 shadow-2xl">
              <div className="flex items-center justify-between gap-4 border-b border-white/10 p-5">
                <div>
                  <p className="text-sm font-black uppercase tracking-widest text-cyan-300">
                    Question bank
                  </p>
                  <h2 className="text-3xl font-black">
                    Reusable question bank
                  </h2>
                  <p className="text-slate-400">
                    Copy a saved question into this quiz. The banked original
                    remains unchanged.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={exportQuestionBank}
                    className="border-emerald-300/30 bg-emerald-300/10 font-black text-emerald-100"
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Back up bank
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={restoreQuestionBank}
                    className="border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100"
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    Restore bank
                  </Button>
                  {globalSettingsCog}
                  <button
                    onClick={() => setBankOpen(false)}
                    className="grid h-12 w-12 place-items-center rounded-xl border border-white/10"
                    aria-label="Close question bank"
                  >
                    <X />
                  </button>
                </div>
              </div>
              <div className="border-b border-white/10 p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-black text-cyan-200">
                    {questionBank.length}{" "}
                    {questionBank.length === 1 ? "question" : "questions"} in
                    the bank
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {lastDeletedBankQuestion && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={undoDeleteBankQuestion}
                        className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
                        title="Restore the most recently deleted banked question."
                      >
                        <Undo2 className="mr-2 h-4 w-4" />
                        Undo delete
                      </Button>
                    )}
                    <p className="text-sm text-slate-400">
                      Showing {filteredBank.length}
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-[1fr_230px_220px]">
                  <label className="relative">
                                        <input
                      className="editbox w-full"
                      placeholder="Search question bank..."
                      value={bankSearch}
                      onChange={(e) => setBankSearch(e.target.value)}
                    />
                  </label>
                  <select
                    className="editbox"
                    value={bankCategory}
                    onChange={(e) => setBankCategory(e.target.value)}
                  >
                    {bankCategories.map((category) => (
                      <option key={category} value={category}>
                        {category === "all" ? "All categories" : category}
                      </option>
                    ))}
                  </select>
                  <select
                    className="editbox"
                    value={bankSort}
                    onChange={(e) => setBankSort(e.target.value)}
                  >
                    <option value="newest">Newest saved</option>
                    <option value="oldest">Oldest saved</option>
                    <option value="wording">Question wording</option>
                    <option value="category">Category</option>
                  </select>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {filteredBank.length ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredBank.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-white/10 bg-slate-950/55 p-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                              {item.category || "Uncategorised"}
                            </p>
                            <h3 className="mt-2 text-xl font-black">
                              {item.text}
                            </h3>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => beginEditBankQuestion(item)}
                              className="flex items-center gap-2 rounded-lg border border-cyan-300/20 px-3 py-2 text-cyan-200 hover:bg-cyan-300/10"
                              aria-label="Edit banked question"
                            >
                              <><Pencil className="h-4 w-4" /><span className="font-bold">Edit</span></>
                            </button>
                            <button
                              onClick={() => requestDeleteBankQuestion(item)}
                              className="text-rose-300"
                              aria-label="Delete banked question"
                            >
                              <Trash2 className="h-5 w-5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          {item.choices.map((choice, i) => (
                            <p
                              key={i}
                              className={`rounded-xl border p-2 text-sm ${i === item.correctChoiceIndex ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-100" : "border-white/10 text-slate-300"}`}
                            >
                              {String.fromCharCode(65 + i)} · {choice}
                            </p>
                          ))}
                        </div>
                        {item.explanation && (
                          <p className="mt-3 text-sm text-slate-400">
                            {item.explanation}
                          </p>
                        )}
                        <Button
                          onClick={() => addBankQuestionToQuiz(item)}
                          className="mt-4 w-full bg-cyan-300 font-black text-slate-950 hover:bg-yellow-300"
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          Add to this quiz
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid h-full min-h-60 place-items-center text-center">
                    <div>
                      <BookOpen className="mx-auto h-12 w-12 text-slate-600" />
                      <h3 className="mt-3 text-2xl font-black">
                        No banked questions found
                      </h3>
                      <p className="mt-2 text-slate-400">
                        Save a completed question to the bank, or change the
                        search and category filter.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
            {bankEditItem && (
              <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/90 p-5">
                <div className="w-full max-w-4xl rounded-3xl border border-cyan-300/30 bg-slate-900 p-6 shadow-2xl">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-black uppercase tracking-widest text-cyan-300">
                        Question bank
                      </p>
                      <h3 className="text-3xl font-black">
                        Edit banked question
                      </h3>
                    </div>
                    <button
                      onClick={() => setBankEditItem(null)}
                      className="grid h-11 w-11 place-items-center rounded-xl border border-white/10"
                      aria-label="Close edit dialog"
                    >
                      <X />
                    </button>
                  </div>
                  <label className="mt-5 block">
                    <span className="mb-2 block font-black text-cyan-100">
                      Question wording
                    </span>
                    <textarea
                      className="editbox w-full text-lg font-bold"
                      rows={3}
                      placeholder="Type your question here..."
                      value={bankEditItem.text}
                      onChange={(e) =>
                        setBankEditItem((item) => ({
                          ...item,
                          text: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <p className="text-sm text-slate-400">
                    Enter four possible answers below, then click the letter of the correct answer.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {bankEditItem.choices.map((choice, i) => (
                      <div
                        key={i}
                        className={`flex items-center rounded-xl border p-3 ${bankEditItem.correctChoiceIndex === i ? "border-emerald-300 bg-emerald-300/10" : "border-white/10"}`}
                      >
                        <button
                          onClick={() =>
                            setBankEditItem((item) => ({
                              ...item,
                              correctChoiceIndex: i,
                            }))
                          }
                          className="mr-3 grid h-11 w-11 place-items-center rounded-xl bg-white/10"
                        >
                          {bankEditItem.correctChoiceIndex === i ? (
                            <Check />
                          ) : (
                            String.fromCharCode(65 + i)
                          )}
                        </button>
                        <input
                          className="min-w-0 flex-1 bg-transparent outline-none"
                          value={choice}
                          onChange={(e) =>
                            updateBankEditChoice(i, e.target.value)
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <label>
                      <span className="mb-2 block font-black text-cyan-100">
                        Category
                      </span>
                      <input
                        className="editbox w-full"
                        value={bankEditItem.category || ""}
                        onChange={(e) =>
                          setBankEditItem((item) => ({
                            ...item,
                            category: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      <span className="mb-2 block font-black text-cyan-100">
                        Explanation
                      </span>
                      <input
                        className="editbox w-full"
                        value={bankEditItem.explanation || ""}
                        onChange={(e) =>
                          setBankEditItem((item) => ({
                            ...item,
                            explanation: e.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <div className="mt-6 flex justify-end gap-3">
                    <Action onClick={() => setBankEditItem(null)}>
                      Cancel
                    </Action>
                    <Button
                      onClick={saveEditedBankQuestion}
                      className="bg-emerald-300 font-black text-slate-950 hover:bg-yellow-300"
                    >
                      Save banked question
                    </Button>
                  </div>
                </div>
              </div>
            )}
            {bankDeleteTarget && (
              <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/90 p-5">
                <div className="w-full max-w-lg rounded-3xl border border-rose-300/30 bg-slate-900 p-7 shadow-2xl">
                  <Trash2 className="h-12 w-12 text-rose-300" />
                  <h3 className="mt-4 text-3xl font-black">
                    Delete banked question?
                  </h3>
                  <p className="mt-3 text-slate-300">
                    This removes{" "}
                    <strong className="text-white">
                      {bankDeleteTarget.text}
                    </strong>{" "}
                    from the reusable bank. Quizzes already using it will not be
                    changed.
                  </p>
                  <div className="mt-7 grid grid-cols-2 gap-3">
                    <Action onClick={() => setBankDeleteTarget(null)}>
                      Cancel
                    </Action>
                    <Button
                      onClick={confirmDeleteBankQuestion}
                      className="bg-rose-400 font-black text-slate-950 hover:bg-rose-300"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete from bank
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Shell>
    );
  if (screen === "setup")
    return (
      <Shell>
        {top}
        <Header title="Game setup" />
        <div className="mt-5">
          <Action onClick={() => setScreen("editor")}>
            <ArrowLeft className="mr-2 h-4" />
            Back to edit questions
          </Action>
        </div>
        <Panel>
          <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
            <h3 className="text-lg font-black text-cyan-200">Team names</h3>
            <p className="mt-1 text-sm text-slate-400">
              Click or tap a team name below to change it.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {["blue", "red"].map((id) => (
                <input
                  key={id}
                  className={`editbox border ${id === "red" ? "!border-rose-300" : "!border-cyan-300"}`}
                  value={teams[id].name}
                  onChange={(e) =>
                    setTeams((a) => ({
                      ...a,
                      [id]: { ...a[id], name: e.target.value },
                    }))
                  }
                />
              ))}
            </div>
          </section>
          <div className="space-y-5">
            <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
              <h3 className="text-lg font-black text-cyan-200">
                Starting team
              </h3>
              <p className="mt-1 text-sm text-slate-400">
                Choose which team answers first, or let QuizSpark decide
                randomly.
              </p>
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <Choice
                  active={starter === "blue"}
                  onClick={() => setStarter("blue")}
                >
                  {teams.blue.name || "Blue Team"} starts
                </Choice>
                <Choice
                  active={starter === "red"}
                  onClick={() => setStarter("red")}
                >
                  {teams.red.name || "Red Team"} starts
                </Choice>
                <Choice
                  active={starter === "random"}
                  onClick={() => setStarter("random")}
                >
                  Choose starting team randomly
                </Choice>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
              <h3 className="text-lg font-black text-cyan-200">Scoring</h3>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setScoringMode("standard")}
                  className={`rounded-xl border p-4 text-left transition ${
                    scoringMode === "standard"
                      ? "border-amber-300 bg-amber-300/15"
                      : "border-white/10 hover:border-cyan-300/40"
                  }`}
                >
                  <span className="flex items-center gap-2 font-black">
                    <Target className="h-5 w-5" /> Standard scoring
                  </span>
                  <span className="mt-2 block text-sm text-slate-400">
                    Each correct answer scores 1 point. No mystery letters.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setScoringMode("mystery")}
                  className={`rounded-xl border p-4 text-left transition ${
                    scoringMode === "mystery"
                      ? "border-amber-300 bg-amber-300/15"
                      : "border-white/10 hover:border-cyan-300/40"
                  }`}
                >
                  <span className="flex items-center gap-2 font-black">
                    <Gift className="h-5 w-5" /> Mystery scoring
                  </span>
                  <span className="mt-2 block text-sm text-slate-400">
                    After a correct answer, the team chooses a letter to reveal
                    a mystery score.
                  </span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="flex items-center gap-2 text-lg font-black text-cyan-200">
                    <RotateCcw className="h-5 w-5" /> Keep Trying
                  </h3>
                  <p className="mt-1 max-w-3xl text-sm text-slate-400">
                    {wrongMode === "keep"
                      ? "Teams continue guessing until the correct answer is found. Mystery games build towards a decisive two-letter finale where the trailing team has an equal chance of winning or losing."
                      : "A wrong answer ends the question immediately and scores no points. In Mystery games, there is no guaranteed finale outcome. The result depends entirely on the scores earned during play."}
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() =>
                    setWrongMode(wrongMode === "keep" ? "one" : "keep")
                  }
                  variant="outline"
                  className={`min-w-44 font-black ${
                    wrongMode === "keep"
                      ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                      : "border-white/15 bg-white/5 text-slate-300"
                  }`}
                >
                  {wrongMode === "keep"
                    ? "Keep Trying: On"
                    : "Keep Trying: Off"}
                </Button>
              </div>
            </section>
          </div>
          <div className="rounded-2xl border border-cyan-300/20 bg-slate-950/55 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-lg font-black text-cyan-200">
                  Sound controls
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  Sound is optional, adjustable, and remembered for next time.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => {
                  unlockAudio();
                  const updated = setSoundEnabled(!soundSettings.enabled);
                  setSoundSettingsState(updated);
                }}
                variant="outline"
                className={`min-w-44 font-black ${soundSettings.enabled ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200" : "border-white/15 bg-white/5 text-slate-300"}`}
              >
                {soundSettings.enabled ? (
                  <Volume2 className="mr-2 h-5 w-5" />
                ) : (
                  <VolumeX className="mr-2 h-5 w-5" />
                )}
                {soundSettings.enabled ? "Sound: On" : "Sound: Off"}
              </Button>
            </div>
            <div className="mt-5 grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <label
                htmlFor="quiz-volume"
                className="font-black text-slate-200"
              >
                Volume
              </label>
              <input
                id="quiz-volume"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={soundSettings.volume}
                disabled={!soundSettings.enabled}
                onChange={(e) => {
                  const updated = setSoundVolume(Number(e.target.value));
                  setSoundSettingsState(updated);
                }}
                className="w-full accent-cyan-300 disabled:opacity-35"
              />
              <span className="min-w-14 text-right font-black text-cyan-200">
                {Math.round(soundSettings.volume * 100)}%
              </span>
            </div>
            <div className="mt-4 flex justify-end">
              <Button
                type="button"
                disabled={!soundSettings.enabled || soundSettings.volume === 0}
                onClick={() => {
                  unlockAudio();
                  playCorrectSound();
                }}
                variant="outline"
                className={`border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100 ${H}`}
              >
                <Play className="mr-2 h-4 w-4" />
                Test sound
              </Button>
            </div>
          </div>
          <Button
            disabled={!quizReady}
            onClick={startGame}
            className="h-16 w-full bg-emerald-300 text-xl font-black text-slate-950 hover:bg-yellow-300"
          >
            Start quiz
          </Button>
        </Panel>
      </Shell>
    );
  if (screen === "results")
    return (
      <>
        <div className="fixed right-6 top-6 z-[60]">{globalSettingsCog}</div>
        <Results
          teams={teams}
          winner={winner}
          onHome={() => {
            setGameSuspended(false);
            setScreen("library");
          }}
        />
      </>
    );
  if (!question) return null;
  return (
    <main className="h-screen min-h-0 overflow-hidden bg-[#07111f] p-5 text-white">
      <div className="grid h-full min-h-0 grid-rows-[96px_minmax(0,1fr)_104px] gap-4">
        <header className="rounded-2xl bg-slate-900/80 p-4">
          <div className="flex justify-between">
            <div>
              <p className="font-black text-cyan-300">{question.category}</p>
              <p className="mt-1 text-2xl font-black leading-tight text-white">
                Question {questionIndex + 1} of {questions.length}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Action
                onClick={() => {
                  setPaused(true);
                  setGameSuspended(true);
                  setEditIndex(questionIndex);
                  setScreen("editor");
                }}
              >
                <ArrowLeft className="mr-2 h-4" />
                Return to edit
              </Action>
              {globalSettingsCog}
            </div>
          </div>
          <Progress value={((questionIndex + 1) / questions.length) * 100} />
        </header>
        <div className="grid min-w-0 grid-cols-[minmax(0,22fr)_minmax(0,56fr)_minmax(0,22fr)] gap-5">
          <Score
            team={teams.blue}
            active={activeTeam === "blue"}
            celebrating={celebratingTeam === "blue"}
            points={pointsWon}
            maximum={maximum}
          />
          <section className="relative min-h-0 rounded-3xl bg-slate-900/80 p-7 [@media(max-height:850px)]:p-4 [&:has(.mystery-overlay)>:not(.mystery-overlay)]:invisible">
            <p className={`text-center text-3xl font-black ${activeTeam === "red" ? "text-rose-300" : "text-cyan-300"}`}>
 {teams[activeTeam].name} answering
 </p>
            <h1 className="mb-4 mt-8 text-center text-4xl font-black">
              {question.text}
            </h1>
            {phase === "answering" && (
              <p className="mb-5 text-center text-base font-bold text-cyan-200">
                Choose an answer: click it or press A-D.
              </p>
            )}
            <div className="grid grid-cols-2 gap-4">
              {question.choices.map((a, i) => {
                const wrong = wrongChoices.includes(i),
                  flash = wrongFlash === i,
                  correct = i === question.correctChoiceIndex;
                return (
                  <button
                    key={i}
                    disabled={
                      phase !== "answering" || wrong || wrongFlash !== null
                    }
                    onClick={() => selectAnswer(i)}
                    className={`min-h-28 [@media(max-height:850px)]:min-h-20 [@media(max-height:700px)]:min-h-16 rounded-xl border p-5 [@media(max-height:850px)]:p-3 text-2xl font-black ${selectedAnswer === i ? "border-cyan-300" : "border-white/10"} ${flash ? "bg-rose-400/25" : ""} ${phase === "correct" && correct ? "bg-emerald-300/25" : ""} ${wrong ? "opacity-30" : ""}`}
                  >
                    {String.fromCharCode(65 + i)} · {a}
                    {flash && <XCircle className="ml-auto" />}
                  </button>
                );
              })}
            </div>
            {phase === "answering" ? (
              <Button
                disabled={selectedAnswer === null}
                onClick={checkAnswer}
                className="mt-5 h-16 w-full bg-cyan-300 text-xl font-black text-slate-950"
              >
                Check answer or press Enter
              </Button>
            ) : phase === "correct" ? (
              <Message>Correct!</Message>
            ) : phase === "incorrect" ? (
              <>
                <Message>
                  Not this time. The answer is{" "}
                  {question.choices[question.correctChoiceIndex]}.
                </Message>
                <Button
                  onClick={nextQuestion}
                  className={`mt-5 h-16 w-full bg-amber-300 text-xl font-black text-slate-950 ${H}`}
                >
                  {finalQuestion
                    ? "Show results or press Enter"
                    : "Next question or press Enter"}
                </Button>
              </>
            ) : phase === "scoring" ? (
              <>
                <Message>Correct! {question.explanation}</Message>
                {!finalQuestion && (
                  <Button
                    disabled={!readyForNext}
                    onClick={nextQuestion}
                    className={`mt-5 h-16 w-full bg-amber-300 text-xl font-black text-slate-950 ${H}`}
                  >
                    Next question or press Enter
                  </Button>
                )}
              </>
            ) : null}
            {phase === "tiles" && (
              <TileBoard
                tiles={tiles}
                selected={selectedTileId}
                phase={tilePhase}
                choose={chooseTile}
              />
            )}
          </section>
          <Score
            team={teams.red}
            active={activeTeam === "red"}
            celebrating={celebratingTeam === "red"}
            points={pointsWon}
            maximum={maximum}
          />
        </div>
        <footer className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-6 rounded-xl bg-slate-900/80 px-5">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/45 px-4 py-3">
            <span className="mr-1 whitespace-nowrap text-sm font-black uppercase tracking-wider text-cyan-200">
              Presenter controls
            </span>
            <button
              disabled={!history.length}
              onClick={undo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-bold transition hover:border-amber-300/40 hover:bg-amber-300/10 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
              Undo <span className="text-xs text-slate-400">U / Backspace</span>
            </button>
            <button
              onClick={() => setPaused((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-bold transition hover:border-cyan-300/40 hover:bg-cyan-300/10"
            >
              {paused ? (
                <Play className="h-4 w-4" />
              ) : (
                <Pause className="h-4 w-4" />
              )}
              {paused ? "Resume" : "Pause"}{" "}
              <span className="text-xs text-slate-400">Space</span>
            </button>
          </div>
          <div className="flex min-w-0 flex-col items-center justify-center">
            {scoringMode === "mystery" && phase === "tiles" ? (
              <>
                <span className="mb-2 text-lg font-black uppercase tracking-wider text-amber-100">
                  Each mystery letter may reveal
                </span>
                <div className="flex justify-center gap-4">
                  {displayScores.map((score, i) => {
                    const revealedScore = selectedTileId
                        ? tiles.find((tile) => tile.id === selectedTileId)
                            ?.revealedPoints
                        : null,
                      isRevealed = revealedScore === score;
                    return (
                      <motion.span
                        key={`${score}-${i}`}
                        animate={
                          isRevealed
                            ? {
                                scale: [1, 1.22, 1],
                                boxShadow: [
                                  "0 0 0 rgba(251,191,36,0)",
                                  "0 0 34px rgba(251,191,36,.95)",
                                  "0 0 0 rgba(251,191,36,0)",
                                ],
                              }
                            : {
                                scale: 1,
                                boxShadow: "0 0 0 rgba(251,191,36,0)",
                              }
                        }
                        transition={
                          isRevealed
                            ? { duration: 0.8, repeat: 2 }
                            : { duration: 0.2 }
                        }
                        className={`grid h-16 min-w-16 place-items-center rounded-2xl border-2 px-4 text-3xl font-black ${isRevealed ? "border-yellow-200 bg-yellow-300 text-slate-950" : "border-amber-300/50 bg-amber-300/10 text-amber-100"}`}
                      >
                        {score}
                      </motion.span>
                    );
                  })}
                </div>
              </>
            ) : scoringMode === "standard" ? (
              <div className="text-center">
                <span className="block text-sm font-black uppercase tracking-wider text-slate-400">
                  Standard scoring
                </span>
                <span className="mt-1 block text-lg font-black text-cyan-100">
                  Each correct answer scores 1 point
                </span>
              </div>
            ) : (
              <div aria-hidden="true" />
            )}
          </div>
        </footer>
        {paused && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-[#07111f]/95 p-6">
            <div className="text-center">
              <Pause className="mx-auto h-16 w-16 text-cyan-300" />
              <h1 className="mt-4 text-5xl font-black">Quiz paused</h1>
              <button
                onClick={() => setPaused(false)}
                className="mt-7 rounded-2xl border-2 border-cyan-300/50 bg-cyan-300 px-8 py-4 text-xl font-black text-slate-950 transition hover:bg-yellow-300"
              >
                Click here to resume or press Space
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
function Results({ teams, winner, onHome }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        onHome();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [onHome]);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#050b16] p-6 text-white">
      <div className="pointer-events-none absolute inset-0">
        {Array.from({ length: 28 }, (_, i) => (
          <motion.span
            key={i}
            className={`absolute rounded-full ${i % 3 === 0 ? "bg-amber-300" : i % 3 === 1 ? "bg-cyan-300" : "bg-rose-300"}`}
            style={{
              left: `${(i * 37) % 100}%`,
              top: `${(i * 53) % 100}%`,
              width: 6 + (i % 5) * 3,
              height: 6 + (i % 5) * 3,
            }}
            animate={{
              opacity: [0, 1, 0],
              scale: [0, 1.8, 0.3],
              y: [0, -35 - (i % 4) * 18],
            }}
            transition={{
              duration: 2.2 + (i % 5) * 0.25,
              delay: (i % 9) * 0.16,
              repeat: Infinity,
            }}
          />
        ))}
      </div>
      <div className="relative z-10 grid min-h-[calc(100vh-3rem)] place-items-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.72 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-5xl rounded-[2.5rem] border border-amber-300/35 bg-slate-900/90 p-8 text-center shadow-[0_0_90px_rgba(251,191,36,.22)]"
        >
          <Sparkles className="mx-auto h-20 w-20 text-amber-300" />
          <motion.h1
            animate={{ scale: [1, 1.045, 1] }}
            transition={{ duration: 1.7, repeat: Infinity }}
            className="mt-4 text-7xl font-black text-amber-100"
          >
            {winner ? `${winner.name} wins!` : "It’s a draw!"}
          </motion.h1>
          <div className="mt-9 grid grid-cols-2 gap-6">
            {[teams.blue, teams.red].map((t) => (
              <div
                key={t.id}
                className={`rounded-3xl border-2 p-7 ${winner?.id === t.id ? "border-amber-300 bg-amber-300/10" : t.id === "red" ? "border-rose-300/35" : "border-cyan-300/35"}`}
              >
                <p
                  className={`text-3xl font-black ${t.id === "red" ? "text-rose-200" : "text-cyan-200"}`}
                >
                  {t.name}
                </p>
                <p className="mt-2 text-8xl font-black">{t.score}</p>
                
              </div>
            ))}
          </div>
          <div className="mt-9">
            <Primary onClick={onHome}>Quiz library or press Enter</Primary>
          </div>
        </motion.div>
      </div>
    </main>
  );
}
function TileBoard({ tiles, selected, phase, choose }) {
  const chosen = tiles.find((t) => t.id === selected);
  return (
    <div className="mystery-overlay absolute inset-0 z-40 flex flex-col rounded-3xl bg-[#03070d] p-7">
      <h2 className="text-center text-4xl font-black">
        {phase === "idle"
          ? "Choose a mystery tile"
          : phase === "letter"
            ? "You chose…"
            : "Points won!"}
      </h2>
      {phase === "idle" && (
        <p className="mt-3 text-center text-lg font-bold text-cyan-200">
          Choose a letter: click it or press the matching letter key
        </p>
      )}
      <div className={`grid min-h-0 flex-1 auto-rows-fr gap-3 ${tiles.length > 16 ? "grid-cols-5" : tiles.length > 9 ? "grid-cols-4" : "grid-cols-3"}`}>
        {tiles.map((t) => (
          <motion.button
            key={t.id}
            disabled={t.used || Boolean(selected)}
            onClick={() => choose(t)}
            animate={t.id === selected ? { scale: 1.1 } : { scale: 1 }}
            className={`min-h-0 h-full rounded-xl border text-4xl font-black ${t.id === selected ? "bg-amber-300 text-slate-950" : t.used ? "opacity-20" : ""}`}
          >
            {t.id === selected
              ? phase === "letter"
                ? t.label
                : `+${t.revealedPoints ?? 0}`
              : t.used
                ? "Used"
                : t.label}
          </motion.button>
        ))}
      </div>
      {phase === "points" && (
        <p className="text-center text-7xl font-black">
          +{chosen?.revealedPoints ?? 0}
        </p>
      )}
    </div>
  );
}
function Score({ team, active, celebrating, points, maximum }) {
  const fill = Math.sqrt(Math.min(team.score / maximum, 1)) * 100,
    isRed = team.id === "red";
  return (
    <motion.div
      animate={celebrating ? { scale: [1, 1.03, 1] } : { scale: 1 }}
      className={`relative overflow-hidden rounded-3xl border bg-slate-900/80 p-5 text-center transition-shadow duration-200 ${isRed ? "border-rose-300" : "border-cyan-300"} ${active ? (isRed ? "shadow-[inset_0_0_0_3px_rgb(253_164_175)]" : "shadow-[inset_0_0_0_3px_rgb(103_232_249)]") : ""}`}
    >
      <h2 className="text-4xl font-black">{team.name}</h2>
      <motion.div
        animate={{ height: `${fill}%` }}
        transition={{ duration: 3 }}
        className={`absolute inset-x-0 bottom-0 ${isRed ? "bg-rose-400/30" : "bg-cyan-300/25"}`}
      />
      <p className="relative z-10 mt-32 text-8xl font-black">{team.score}</p>
      {celebrating && (
        <p className="relative z-10 text-5xl font-black">+{points}</p>
      )}
    </motion.div>
  );
}
function DeleteDialog({ quiz, cancel, confirm }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/85 p-6">
      <div className="w-full max-w-lg rounded-3xl border border-rose-300/30 bg-slate-900 p-7">
        <h2 className="text-3xl font-black">Delete this quiz?</h2>
        <p className="mt-3 text-slate-300">
          You are about to permanently delete{" "}
          <strong className="text-white">{quiz.title}</strong>.
        </p>
        <div className="mt-7 grid grid-cols-2 gap-3">
          <Action onClick={cancel}>Cancel</Action>
          <Button
            onClick={confirm}
            className="bg-rose-400 font-black text-slate-950"
          >
            Delete quiz
          </Button>
        </div>
      </div>
    </div>
  );
}
function Notice({ ok, onClose, children }) {
  return (
    <div
      className={`mt-4 rounded-xl border p-4 font-bold ${ok ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200" : "border-rose-300/30 bg-rose-300/10 text-rose-200"}`}
    >
      {children}
      <button onClick={onClose} className="ml-3 underline">
        Dismiss
      </button>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-black uppercase text-cyan-200">
        {label}
      </span>
      {children}
    </label>
  );
}
function Shell({ children, wide }) {
  return (
    <main className="min-h-screen bg-[#07111f] p-6 text-white">
      <div className={`mx-auto ${wide ? "max-w-7xl" : "max-w-6xl"}`}>
        {children}
      </div>
    </main>
  );
}
function Header({ title, subtitle }) {
  return (
    <header>
      <p className="font-black uppercase text-cyan-300">QuizSpark</p>
      <h1 className="mt-2 text-5xl font-black">{title}</h1>
      {subtitle && <p className="mt-2 text-slate-400">{subtitle}</p>}
    </header>
  );
}
function Panel({ children, noMargin }) {
  return (
    <Card
      className={`${noMargin ? "" : "mt-6"} border-white/10 bg-slate-900/85 text-white`}
    >
      <CardContent className="space-y-5 p-7">{children}</CardContent>
    </Card>
  );
}
function Primary({ children, ...p }) {
  return (
    <Button
      {...p}
      className={`h-14 bg-cyan-300 px-7 text-lg font-black text-slate-950 ${H}`}
    >
      {children}
    </Button>
  );
}
function Action({ children, ...p }) {
  return (
    <Button
      {...p}
      variant="outline"
      className={`border-white/10 bg-transparent text-white ${H}`}
    >
      {children}
    </Button>
  );
}
function Choice({ active, children, ...p }) {
  return (
    <button
      {...p}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border p-3 font-black ${active ? "border-amber-300 bg-amber-300/15" : "border-white/10"}`}
    >
      {children}
    </button>
  );
}
function Message({ children }) {
  return (
    <p className="mt-5 rounded-xl border p-4 text-center text-xl font-black text-emerald-100">
      {children}
    </p>
  );
}
