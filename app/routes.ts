import { type RouteConfig, index, route } from "@react-router/dev/routes";

/**
 * Explicit route table for QuizSpark Online (mirrors HolyTrinityThealeWebsite).
 */
export default [
  // Better Auth API
  route("api/auth/*", "routes/api.auth.$.tsx"),

  // QuizSpark JSON APIs
  route("api/ai-quiz", "routes/api.ai-quiz.ts"),
  route("api/safety", "routes/api.safety.ts"),
  route("api/quizzes", "routes/api.quizzes.ts"),
  route("api/quizzes/:id", "routes/api.quizzes.$id.ts"),
  route("api/bank", "routes/api.bank.ts"),
  route("api/bank/:id", "routes/api.bank.$id.ts"),
  route("api/settings", "routes/api.settings.ts"),
  route("api/sessions", "routes/api.sessions.ts"),
  route("api/sessions/:id", "routes/api.sessions.$id.ts"),
  route("api/rooms/:code", "routes/api.rooms.$code.ts"),

  // Core app pages
  index("routes/home.tsx"),
  route("audience-quiz", "routes/audience-quiz.tsx"),
  route("guides", "routes/guides.tsx"),
  route("guides/:guide", "routes/guides.$guide.tsx"),
  route("download", "routes/download.tsx"),
  route("explore", "routes/explore.tsx"),
  route("share/:slug", "routes/share.$slug.tsx"),
  route("share/:slug/play", "routes/share.$slug.play.tsx"),
  route("quizzes/:id/edit", "routes/quizzes.$id.edit.tsx"),
  route("quizzes/:id/play", "routes/quizzes.$id.play.tsx"),
  route("sessions/:id/remote", "routes/sessions.$id.remote.tsx"),
  route("join", "routes/join.tsx"),
  route("join/:code", "routes/join.$code.tsx"),

  // Auth, account & admin
  route("login", "routes/login.tsx"),
  route("register", "routes/register.tsx"),
  route("forgot-password", "routes/forgot-password.tsx"),
  route("reset-password", "routes/reset-password.tsx"),
  route("account", "routes/account.tsx"),
  route("admin", "routes/admin.tsx"),

  // Legal / OAuth verification pages
  route("privacy", "routes/privacy.tsx"),
  route("terms", "routes/terms.tsx"),
] satisfies RouteConfig;
