import { useEffect, useState, type FormEvent } from 'react';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import {
  verifySupabaseConnection,
  type SupabaseConnectionDiagnostics,
} from '../../services/supabase/client.ts';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { CurrencyInput, SelectInput, TextInput } from '../../components/ui/Input.tsx';
import { Alert, EmptyState, ErrorState, Modal, TableSkeleton } from '../../components/ui/Feedback.tsx';

type AuthFormMode = 'signin' | 'signup' | 'forgot';

export function SettingsAuthView() {
  const { theme, setTheme } = useTheme();
  const {
    supabaseConfigured,
    session,
    authLoading,
    authError,
    isRecoveryMode,
    pendingVerificationEmail,
    userProfile,
    memberships,
    activeMembership,
    effectiveRole,
    signIn,
    signUp,
    resendVerification,
    requestPasswordReset,
    updatePassword,
    updateProfile,
    bootstrapOrganization,
    switchOrganization,
    signOut,
    clearAuthError,
    clearRecoveryMode,
  } = useAppSession();

  const [authMode, setAuthMode] = useState<AuthFormMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Profile editing state
  const [profileName, setProfileName] = useState('');
  const [profileLocale, setProfileLocale] = useState('id-ID');
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  // Tenant bootstrap state (when authenticated user has no organization yet)
  const [orgName, setOrgName] = useState('');
  const [orgSlug, setOrgSlug] = useState('');
  const [orgCurrency, setOrgCurrency] = useState('IDR');
  const [orgIndustry, setOrgIndustry] = useState('MANUFACTURING');

  // Connection diagnostics
  const [diagnostics, setDiagnostics] = useState<SupabaseConnectionDiagnostics | null>(null);
  const [checkingConn, setCheckingConn] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setProfileName(userProfile.fullName);
      setProfileLocale(userProfile.locale || 'id-ID');
    }
  }, [userProfile]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthNotice(null);
    if (!email.trim() || !password) return;
    try {
      await signIn(email.trim(), password);
      setPassword('');
    } catch {
      // Error surfaced via authError
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setAuthNotice(null);
    if (!email.trim() || password.length < 6) return;
    try {
      const res = await signUp({
        email: email.trim(),
        password,
        fullName: fullName.trim() || undefined,
      });
      setPassword('');
      if (res.requiresEmailVerification) {
        setAuthNotice(`Verification link sent to ${email.trim()}. Confirm your email to activate session.`);
      } else {
        setAuthNotice('Account registered and session activated.');
      }
    } catch {
      // Error surfaced via authError
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setAuthNotice(null);
    if (!email.trim()) return;
    try {
      await requestPasswordReset(email.trim());
      setAuthNotice(`Password recovery instructions sent to ${email.trim()}.`);
    } catch {
      // Error surfaced via authError
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setAuthNotice(null);
    if (newPassword.length < 6) return;
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setAuthNotice('Password updated successfully.');
    } catch {
      // Error surfaced via authError
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileSavedMsg(null);
    try {
      await updateProfile({
        fullName: profileName,
        locale: profileLocale,
        themePreference: theme,
      });
      setProfileSavedMsg('User profile persisted to PostgreSQL.');
    } catch {
      // Error surfaced via authError
    }
  };

  const handleBootstrapOrg = async (e: FormEvent) => {
    e.preventDefault();
    setAuthNotice(null);
    if (!orgName.trim()) return;
    try {
      await bootstrapOrganization({
        name: orgName.trim(),
        slug: orgSlug.trim() || undefined,
        baseCurrency: orgCurrency,
        industry: orgIndustry,
      });
      setOrgName('');
      setOrgSlug('');
      setAuthNotice('Organization workspace, initial accounting period, and starter COA provisioned.');
    } catch {
      // Error surfaced via authError
    }
  };

  const runDiagnostics = async () => {
    setCheckingConn(true);
    try {
      const result = await verifySupabaseConnection();
      setDiagnostics(result);
    } finally {
      setCheckingConn(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
          Settings, Authentication &amp; Design System
        </h1>
        <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
          Manage Supabase authentication, organization workspace onboarding, backend health diagnostics, interface theme, and UI primitives.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfacePanel
          title="Supabase Authentication &amp; Tenant Session"
          subtitle="Connects to Supabase Auth & PostgreSQL RLS using VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY)."
          action={
            <Button size="sm" variant="secondary" onClick={runDiagnostics} disabled={checkingConn}>
              {checkingConn ? 'Checking...' : 'Check Connection'}
            </Button>
          }
        >
          <div className="space-y-4">
            {diagnostics && (
              <Alert
                tone={
                  diagnostics.configured && diagnostics.authReachable && diagnostics.databaseReachable
                    ? 'positive'
                    : diagnostics.configured
                      ? 'warning'
                      : 'negative'
                }
                title={`Connection Diagnostics (${diagnostics.latencyMs}ms)`}
              >
                <div className="space-y-1 text-xs">
                  <p>
                    Env Configured: <strong className="font-mono">{String(diagnostics.configured)}</strong> ·
                    Auth Reachable: <strong className="font-mono">{String(diagnostics.authReachable)}</strong> ·
                    PostgreSQL RLS: <strong className="font-mono">{String(diagnostics.databaseReachable)}</strong> ·
                    Storage Bucket:{' '}
                    <strong className="font-mono">
                      {diagnostics.storageReachable === null ? 'Requires Sign-In' : String(diagnostics.storageReachable)}
                    </strong>
                  </p>
                  {diagnostics.issues.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-ink-secondary">
                      {diagnostics.issues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </Alert>
            )}

            {authNotice && (
              <Alert tone="info" title="Authentication Update">
                {authNotice}
              </Alert>
            )}

            {authError && (
              <Alert tone="negative" title={authError.code}>
                {authError.userMessage}
              </Alert>
            )}

            {!supabaseConfigured ? (
              <Alert tone="warning" title="Environment Variables Required">
                Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (or <code>VITE_SUPABASE_ANON_KEY</code>) in your environment secrets to enable live Supabase Auth, PostgreSQL RLS persistence, and private Storage attachments. Offline IndexedDB sandbox remains fully operational.
              </Alert>
            ) : isRecoveryMode ? (
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <Alert tone="info" title="Password Recovery Session">
                  Enter a new password (minimum 6 characters) to complete recovery.
                </Alert>
                <TextInput
                  id="recovery-new-password"
                  label="New Password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <div className="flex items-center gap-2">
                  <Button type="submit" disabled={authLoading || newPassword.length < 6}>
                    {authLoading ? 'Updating...' : 'Save New Password'}
                  </Button>
                  <Button type="button" variant="ghost" onClick={clearRecoveryMode}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : session ? (
              <div className="space-y-5">
                <Alert tone="positive" title="Authenticated Session Active">
                  Signed in as <span className="font-mono">{session.user.email}</span> · Effective DB Role:{' '}
                  <span className="font-mono font-semibold">{effectiveRole}</span>
                </Alert>

                {memberships.length > 0 ? (
                  <div className="space-y-3 border border-subtle rounded-md p-3.5 bg-elevated/30">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-ink-secondary">Active Tenant Organization</span>
                      <span className="font-mono text-accent">
                        {activeMembership?.organizationName} ({activeMembership?.baseCurrency})
                      </span>
                    </div>
                    {memberships.length > 1 && (
                      <SelectInput
                        label="Switch Organization Workspace"
                        value={activeMembership?.organizationId ?? ''}
                        onChange={(e) => void switchOrganization(e.target.value)}
                        options={memberships.map((m) => ({
                          value: m.organizationId,
                          label: `${m.organizationName} (${m.roleCode})`,
                        }))}
                      />
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={handleBootstrapOrg}
                    className="space-y-3 border border-warning/40 rounded-md p-3.5 bg-warning/5"
                  >
                    <p className="text-xs font-semibold text-ink-primary">
                      Initialize Your Tenant Organization Workspace
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Your user account has no active organization membership yet. Create an organization to provision an open fiscal period, starter COA, and owner role via secure RPC.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <TextInput
                        label="Organization Name"
                        placeholder="PT Nusantara Manufaktur"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        required
                      />
                      <TextInput
                        label="Workspace Slug (Optional)"
                        placeholder="nusantara-mfg"
                        value={orgSlug}
                        onChange={(e) => setOrgSlug(e.target.value)}
                      />
                      <SelectInput
                        label="Base Currency (ISO 4217)"
                        value={orgCurrency}
                        onChange={(e) => setOrgCurrency(e.target.value)}
                        options={['IDR', 'USD', 'SGD', 'EUR', 'JPY'].map((c) => ({
                          value: c,
                          label: c,
                        }))}
                      />
                      <SelectInput
                        label="Primary Industry"
                        value={orgIndustry}
                        onChange={(e) => setOrgIndustry(e.target.value)}
                        options={[
                          { value: 'MANUFACTURING', label: 'Manufacturing' },
                          { value: 'SERVICES', label: 'Professional Services' },
                          { value: 'RETAIL', label: 'Retail & Distribution' },
                          { value: 'SAAS', label: 'SaaS / Technology' },
                          { value: 'CONSTRUCTION', label: 'Construction / Project' },
                          { value: 'GENERAL', label: 'Multi-Industry' },
                        ]}
                      />
                    </div>
                    <Button type="submit" size="sm" disabled={authLoading || orgName.trim().length < 2}>
                      {authLoading ? 'Provisioning...' : 'Create Organization Workspace'}
                    </Button>
                  </form>
                )}

                <form onSubmit={handleSaveProfile} className="space-y-3 border-t border-subtle pt-4">
                  <p className="text-xs font-semibold text-ink-primary">User Profile</p>
                  {profileSavedMsg && (
                    <Alert tone="positive" title="Profile Updated">
                      {profileSavedMsg}
                    </Alert>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <TextInput
                      label="Full Name"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      required
                    />
                    <SelectInput
                      label="Locale"
                      value={profileLocale}
                      onChange={(e) => setProfileLocale(e.target.value)}
                      options={[
                        { value: 'id-ID', label: 'Indonesia (id-ID)' },
                        { value: 'en-US', label: 'English US (en-US)' },
                        { value: 'en-SG', label: 'English SG (en-SG)' },
                      ]}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button type="submit" size="sm" variant="secondary" disabled={authLoading}>
                      Save Profile
                    </Button>
                    <Button variant="danger" size="sm" onClick={signOut} disabled={authLoading}>
                      Sign Out
                    </Button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-subtle pb-3">
                  <Button
                    type="button"
                    size="sm"
                    variant={authMode === 'signin' ? 'primary' : 'ghost'}
                    onClick={() => {
                      clearAuthError();
                      setAuthNotice(null);
                      setAuthMode('signin');
                    }}
                  >
                    Sign In
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={authMode === 'signup' ? 'primary' : 'ghost'}
                    onClick={() => {
                      clearAuthError();
                      setAuthNotice(null);
                      setAuthMode('signup');
                    }}
                  >
                    Create Account
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={authMode === 'forgot' ? 'primary' : 'ghost'}
                    onClick={() => {
                      clearAuthError();
                      setAuthNotice(null);
                      setAuthMode('forgot');
                    }}
                  >
                    Forgot Password
                  </Button>
                </div>

                {pendingVerificationEmail && (
                  <Alert tone="warning" title="Email Verification Pending">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>Verify email sent to {pendingVerificationEmail}.</span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void resendVerification(pendingVerificationEmail)}
                        disabled={authLoading}
                      >
                        Resend Verification
                      </Button>
                    </div>
                  </Alert>
                )}

                {authMode === 'signin' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <TextInput
                      id="auth-email"
                      label="Work Email"
                      type="email"
                      placeholder="finance.lead@company.com"
                      value={email}
                      onChange={(e) => {
                        clearAuthError();
                        setEmail(e.target.value);
                      }}
                      required
                    />
                    <TextInput
                      id="auth-password"
                      label="Password"
                      type="password"
                      placeholder="Enter password"
                      value={password}
                      onChange={(e) => {
                        clearAuthError();
                        setPassword(e.target.value);
                      }}
                      required
                    />
                    <Button type="submit" disabled={authLoading}>
                      {authLoading ? 'Signing In...' : 'Sign In'}
                    </Button>
                  </form>
                )}

                {authMode === 'signup' && (
                  <form onSubmit={handleSignUp} className="space-y-4">
                    <TextInput
                      id="signup-name"
                      label="Full Name"
                      placeholder="e.g., Agus Wiratama"
                      value={fullName}
                      onChange={(e) => {
                        clearAuthError();
                        setFullName(e.target.value);
                      }}
                      required
                    />
                    <TextInput
                      id="signup-email"
                      label="Work Email"
                      type="email"
                      placeholder="finance.lead@company.com"
                      value={email}
                      onChange={(e) => {
                        clearAuthError();
                        setEmail(e.target.value);
                      }}
                      required
                    />
                    <TextInput
                      id="signup-password"
                      label="Password (Min 6 characters)"
                      type="password"
                      placeholder="Create strong password"
                      value={password}
                      onChange={(e) => {
                        clearAuthError();
                        setPassword(e.target.value);
                      }}
                      required
                    />
                    <Button type="submit" disabled={authLoading || password.length < 6}>
                      {authLoading ? 'Registering...' : 'Register Account'}
                    </Button>
                  </form>
                )}

                {authMode === 'forgot' && (
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <TextInput
                      id="forgot-email"
                      label="Registered Email"
                      type="email"
                      placeholder="finance.lead@company.com"
                      value={email}
                      onChange={(e) => {
                        clearAuthError();
                        setEmail(e.target.value);
                      }}
                      required
                    />
                    <Button type="submit" disabled={authLoading}>
                      {authLoading ? 'Sending...' : 'Send Recovery Link'}
                    </Button>
                  </form>
                )}
              </div>
            )}
          </div>
        </SurfacePanel>

        <SurfacePanel
          title="Terminal Theme &amp; Optical Mode"
          subtitle="Dark Mode is the default for prolonged analytical sessions; Light Mode is provided as a full semantic alternative."
        >
          <div className="flex items-center gap-3">
            <Button
              variant={theme === 'dark' ? 'primary' : 'secondary'}
              onClick={() => setTheme('dark')}
            >
              Dark Mode (Default)
            </Button>
            <Button
              variant={theme === 'light' ? 'primary' : 'secondary'}
              onClick={() => setTheme('light')}
            >
              Light Mode
            </Button>
          </div>
          <p className="text-xs text-ink-secondary mt-4 leading-relaxed">
            Active mode: <span className="font-mono text-ink-primary">{theme}</span>. Color tokens use CSS custom properties paired with Tailwind <code>@custom-variant dark</code> so surface and text contrast remain consistent across both modes.
          </p>
        </SurfacePanel>
      </div>

      <SurfacePanel
        title="Design System Component States"
        subtitle="Standardized feedback states, buttons, currency input, and modal dialog primitives."
        action={
          <Button size="sm" variant="secondary" onClick={() => setModalOpen(true)}>
            Open Dialog Preview
          </Button>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Primary Action</Button>
            <Button variant="secondary">Secondary Action</Button>
            <Button variant="ghost">Ghost Action</Button>
            <Button variant="danger">Destructive Action</Button>
          </div>

          <div className="max-w-xs">
            <CurrencyInput
              id="showcase-currency"
              label="Sample Currency Input (ISO 4217)"
              currency="IDR"
              defaultValue="1500000"
              helperText="Tabular numerals aligned right"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <EmptyState
              title="Empty State Pattern"
              description="Explicitly guides users on what data belongs in a ledger or table before entries are created."
            />
            <ErrorState
              title="Error State Pattern"
              message="Safe user-facing recovery message without stack traces or secret leakage."
            />
          </div>

          <div>
            <p className="text-xs font-medium text-ink-secondary mb-2">
              Loading Skeleton Pattern
            </p>
            <TableSkeleton rows={2} columns={4} />
          </div>
        </div>
      </SurfacePanel>

      <Modal
        isOpen={modalOpen}
        title="Dialog Primitive Verification"
        onClose={() => setModalOpen(false)}
      >
        <p className="text-xs text-ink-secondary leading-relaxed">
          Modal dialogs enforce accessible focus semantics, clean hairline framing, and explicit close controls without nested card clutter.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setModalOpen(false)}>
            Close
          </Button>
        </div>
      </Modal>
    </div>
  );
}
