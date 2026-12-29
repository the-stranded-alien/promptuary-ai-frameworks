// What is special about this course. Everything in kit/ is shared and copied from ../learn-kit: never edit it here.
export const APP_VERSION = "0.15";
export const RELEASES = [
  { version: "0.15", date: "2026-12-29", notes: ["See the slides without the logo and the name: press Slides, then Hide Promptuary branding", "The page keeps its colours while you download slides"] },
  { version: "0.14", date: "2026-12-29", notes: ["See any lesson as slides: press Slides at the top, and use the arrow keys", "Take the slides with you, as PowerPoint or PDF: one lesson, a module or the whole course", "Present with speaker notes and a timer in a second window", "Slides have their own theme, and drawings and charts work on them"] },
  { version: "0.13", date: "2026-12-24", notes: ["New: a quiz with questions from every lesson, and flash cards for all the words", "Questions you miss and words you see come back after 1, 3, 7, 16 and 35 days", "Go deeper: lessons now lead to related lessons in the other courses", "Your library shows what to repeat today"] },
  { version: "0.12", date: "2026-12-24", notes: ["Pick a goal on the first page, and see how far you are on each path", "Continue takes you back to the place where you stopped reading", "Search also finds settings, actions and help, and marks the words it found", "Choose lessons by level, length and what you have done"] },
  { version: "0.11", date: "2026-12-24", notes: ["New buttons on every lesson: listen, pause, share and change the font", "In some browsers, summarise or translate a lesson on your own device", "A thin line shows how far you have read, and every lesson has a link to report a mistake", "Every lesson says how hard it is and what to read first"] },
  { version: "0.10", date: "2026-12-24", notes: ["Every lesson has its own address, so you can share it and find it by searching", "Old links still open the right lesson, and Back returns to where you were reading", "Lessons can be read without a connection, and also without JavaScript"] },
  { version: "0.9", date: "2026-12-24", notes: ["Your library: where you stopped, what you saved and what you have done", "Mark a lesson as done, or not done, whenever you like", "A backup now holds your library and settings, and shows what is inside before you add it"] },
  { version: "0.8", date: "2026-12-23", notes: ["Sepia, a warm theme for long reading", "Settings has new sections: Accessibility, Features and App", "Choose the column width, straight edges, and the voice and speed of Listen", "Listen: every lesson can be read aloud"], open: ["appearance", "Choose your theme"] },
  { version: "0.7", date: "2026-12-23", notes: ["A calmer look that is easier on the eyes when you read for long", "The look you know is still there: choose Bold in Settings, Appearance"], open: ["appearance", "Choose your look"] },
  { version: "0.6", date: "2026-12-23", notes: ["Progress that can’t be read is kept aside, and you can download it in Settings", "You are told when your browser can’t save your progress"] },
  { version: "0.5.1", date: "2026-12-23", notes: ["A link to the course now shows a picture when you share it"] },
  { version: "0.5", date: "2026-12-23", notes: ["Four long pages, one for each framework, with every feature in its official docs", "Build a harness: five new lessons with files, helpers, memory, rules and saved steps", "Pydantic AI is explained as it is today: often enough on its own", "The advice for choosing and combining frameworks is new"] },
  { version: "0.4", date: "2026-12-23", notes: ["Drawings you can play or step through, for every difficult idea", "Charts with sliders: tokens, retries, crashes and more", "Build a team of frameworks, and see who does what", "New lessons: six shapes of AI work, a complete project, and all the words"] },
  { version: "0.3", date: "2026-12-23", notes: ["New pages for beginners: each framework in plain words", "Who does what when you use two, three or four together", "Detailed setup steps, and a tour of the Temporal Web UI", "Wider lessons, with On this page at the right edge"] },
  { version: "0.2", date: "2026-12-23", notes: ["A new look: thick lines, flat colours and hard shadows", "Choose the text font, the code font, the size and the line spacing in Settings", "Start here now offers the next lesson you haven’t read", "The side list shows how far you are, and lessons show the section you are in"] },
  { version: "0.1", date: "2026-12-23", notes: ["Guides to Pydantic AI, LangChain, LangGraph and Temporal, with examples you can run", "The same task written four ways", "A simpler story, with sixteen offices you can break", "Search, themes, and a backup of your progress"] },
];

// Names are permanent: they hold people's progress. chapters-read and backend-address are from before this was a Promptuary app.
export const KEYS = { look: "ai-frameworks-look", seen: "ai-frameworks-seen-version", read: "chapters-read", backend: "backend-address", theme: "ai-frameworks-theme", contrast: "ai-frameworks-contrast", motion: "ai-frameworks-motion", speech: "ai-frameworks-speech", library: "ai-frameworks-library", remember: "ai-frameworks-remember", ai: "ai-frameworks-ai", cards: "ai-frameworks-cards", language: "ai-frameworks-language", backup: "ai-frameworks-last-backup", reading: "ai-frameworks-reading", slides: "ai-frameworks-slides" };

export const COURSE = {
  app: "promptuary-ai-frameworks", // in the names of backups, and the repo on GitHub: never change it
  name: "AI Frameworks",
  called: "AI Frameworks", // in a sentence: "a backup from …"
  about: "A course on Pydantic AI, LangChain, LangGraph and Temporal. It starts with a guide to each one, then puts them together in one simple story.",
  credit: "This course is not made by the makers of these frameworks. Their official docs are linked from every lesson.",
  sample: { text: "An agent is a loop. The model asks for a tool, your code runs it, and the model reads the result.", code: "if tries &lt;= 3 and answer != \"\": return 0O1lI" }, // in Settings, Reading
  tryWord: "retry", // a word the search always finds
  offline: true, // is there a sw.js?
  colour: (name) => `var(--${name})`, // each framework has its own colour, set in style.css
  corrections: {}, // lesson: [["2026-12-24", "What was wrong, and what is right now"]]. Readers see it at the end of the lesson
  kinds: { p: "pydantic_ai", c: "langchain", g: "langgraph", t: "temporal" }, // the colours of boxes in drawings
  help: [
    ["Getting started", "<p>Read the guides in any order. Each one stands alone. The story uses all of them, so it comes last.</p>"],
    ["Running examples", "<p>You can read everything without installing anything. To run examples and offices, start the backend in the project folder, then press <b>Connect</b> at the top.</p><p><button class=\"btn\" data-go=\"setup\">Show me how</button></p>"],
    ["The offices in the story", "<p>Choose a person and open a case. <b>Cut the power</b> really stops the program, and only the one this course started. What is left is what the frameworks saved.</p>"],
  ],
};
