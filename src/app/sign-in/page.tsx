"use client"

import * as React from "react"
import { motion } from "framer-motion"
import {
  GraduationCap,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  FlaskConical,
  Loader2,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { signInAction, facultyTestSignInAction, googleSignInAction } from "@/app/actions/auth"

/* ------------------------------------------------------------------ */
/*  The dossier cover — maroon jacket, embossed register, paper slip   */
/* ------------------------------------------------------------------ */

export default function SignInPage() {
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [remember, setRemember] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [googleLoading, setGoogleLoading] = React.useState(false)
  const [testEmail, settestEmail] = React.useState("")
  const [testLoading, setTestLoading] = React.useState(false)
  const [testError, setTestError] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const result = await signInAction(email, password)
      if (result?.error) setError(result.error)
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true)
    setError(null)
    try {
      await googleSignInAction()
    } catch {
      setGoogleLoading(false)
      setError("Google sign-in failed. Please try again.")
    }
  }

  const handleTestSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setTestError(null)
    setTestLoading(true)
    try {
      const result = await facultyTestSignInAction(testEmail)
      if (result?.error) setTestError(result.error)
    } finally {
      setTestLoading(false)
    }
  }

  const inputCls = cn(
    "w-full h-10 pl-9 pr-3 rounded-md border border-ledger bg-paper text-sm text-ink",
    "placeholder:text-muted-foreground/50",
    "focus:outline-none focus:ring-2 focus:ring-stamp/25 focus:border-stamp/50",
    "transition-all duration-150"
  )

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4 py-12"
      style={{ background: "linear-gradient(160deg, #5C1622 0%, #4A1019 55%, #3D0D14 100%)" }}
    >
      {/* The register — embossed title on the jacket */}
      <motion.header
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="text-center mb-8"
      >
        <div className="flex items-center justify-center gap-2.5 mb-4">
          <GraduationCap size={15} className="text-white/50" />
          <p className="text-xs tracking-[0.18em] text-white/50" style={{ fontVariantCaps: "all-small-caps" }}>
            The University of Lahore
          </p>
        </div>
        <h1
          className="text-4xl sm:text-5xl leading-tight text-[#F4EDE3]"
          style={{ fontFamily: "var(--font-newsreader), Georgia, serif" }}
        >
          Postgraduate Studies<br />
          Quality Appraisal
        </h1>
        <div className="mx-auto mt-5 h-px w-24 bg-white/25" />
        <p className="mt-3 text-xs text-white/45">Dossier · Academic Year 2025–26</p>
      </motion.header>

      {/* The slip — a paper form pinned to the cover */}
      <motion.div
        initial={{ opacity: 0, y: 18, rotate: -0.5 }}
        animate={{ opacity: 1, y: 0, rotate: -0.5 }}
        transition={{ duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[400px] bg-paper rounded-md border border-ledger/80 p-7 sm:p-8"
        style={{ boxShadow: "0 24px 60px -18px rgba(0,0,0,0.5), 0 4px 12px rgba(0,0,0,0.25)" }}
      >
        <h2 className="register-title text-2xl">Sign in</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Head PGSR, reviewers, and administrators
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="si-email" className="text-xs font-medium text-ink">
              University email
            </label>
            <div className="relative">
              <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60 pointer-events-none" />
              <input
                id="si-email"
                type="email"
                autoComplete="email"
                placeholder="name@uol.edu.pk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className={inputCls}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="si-password" className="text-xs font-medium text-ink">
              Password
            </label>
            <div className="relative">
              <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60 pointer-events-none" />
              <input
                id="si-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className={cn(inputCls, "pr-10")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-ink transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-ledger accent-primary"
              />
              <span className="text-xs text-muted-foreground">Keep me signed in</span>
            </label>
            <a href="#" className="text-xs text-stamp font-medium hover:underline underline-offset-4">
              Forgot password?
            </a>
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex items-center gap-2 border-t border-l-2 border-l-destructive border-destructive/20 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
            >
              <AlertCircle size={13} className="shrink-0" />
              {error}
            </motion.div>
          )}

          <button
            type="submit"
            disabled={loading}
            className={cn(
              "w-full h-10 rounded-md text-sm font-semibold flex items-center justify-center gap-2",
              "bg-primary text-primary-foreground",
              "hover:opacity-90 active:opacity-80 transition-opacity",
              "disabled:opacity-60 disabled:cursor-not-allowed",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            )}
          >
            {loading ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        {/* Faculty slip — separate section of the same form */}
        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-ledger" />
          <span className="text-[0.6875rem] text-muted-foreground/70">faculty</span>
          <div className="h-px flex-1 bg-ledger" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
          className={cn(
            "w-full h-10 rounded-md border border-ledger bg-paper text-sm font-medium flex items-center justify-center gap-2.5",
            "hover:bg-muted/40 active:bg-muted transition-colors",
            "disabled:opacity-60 disabled:cursor-not-allowed",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stamp/30"
          )}
        >
          {googleLoading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
          )}
          Sign in with university Google
        </button>

        {process.env.NODE_ENV === "development" && (
          <div className="mt-5 border-t border-dashed border-mature/50 pt-4">
            <div className="mb-2 flex items-center gap-2">
              <FlaskConical size={13} className="text-mature" />
              <p className="text-xs font-medium text-mature">Dev test sign-in</p>
            </div>
            <form onSubmit={handleTestSignIn} className="flex gap-2">
              <input
                type="email"
                placeholder="name@spmo.uol.edu.pk"
                value={testEmail}
                onChange={(e) => settestEmail(e.target.value)}
                required
                className={cn(inputCls, "h-9 pl-3")}
              />
              <button
                type="submit"
                disabled={testLoading}
                className="h-9 shrink-0 rounded-md bg-mature px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {testLoading ? <Loader2 size={13} className="animate-spin" /> : "Test"}
              </button>
            </form>
            {testError && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
                <AlertCircle size={11} className="shrink-0" />
                {testError}
              </p>
            )}
          </div>
        )}
      </motion.div>

      <p className="mt-8 text-center text-[0.6875rem] text-white/35">
        Verified against the SAP employee register ·{" "}
        <a href="mailto:itsupport@uol.edu.pk" className="text-white/55 hover:text-white/80 underline underline-offset-4">
          IT support
        </a>
      </p>
    </div>
  )
}
