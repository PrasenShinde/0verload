import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { homeFor } from '@/routes/guards';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/field';
import { Logo, OrgGlyph } from '@/components/common/Brand';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { ORG_THEMES } from '@/lib/constants';
import { getErrorMessage } from '@/lib/utils';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

const ORGS = [
  { name: "Rubik's Work", slug: 'rubiks-work' },
  { name: 'Logica Work', slug: 'logica-work' },
  { name: 'Neutrinowork', slug: 'neutrinowork' },
];

/** The logo's three bars climb on load: the single orchestrated motion on the page. */
function LoadBars() {
  const bars = [
    { slug: 'rubiks-work', h: '46%', delay: 0.05 },
    { slug: 'logica-work', h: '66%', delay: 0.18 },
    { slug: 'neutrinowork', h: '86%', delay: 0.31 },
  ];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 right-12 hidden h-[62%] items-end gap-5 xl:flex 2xl:right-20">
      {bars.map((b) => (
        <motion.span
          key={b.slug}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: b.delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          style={{ height: b.h, background: `hsl(${ORG_THEMES[b.slug].hsl})`, transformOrigin: 'bottom' }}
          className="block w-14 rounded-full opacity-90 xl:w-20"
        />
      ))}
    </div>
  );
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const onSubmit = async ({ email, password }) => {
    setFormError('');
    try {
      const user = await login(email, password);
      const from = location.state?.from?.pathname;
      navigate(from && from !== '/login' ? from : homeFor(user), { replace: true });
    } catch (err) {
      setFormError(getErrorMessage(err, 'Could not log in. Try again.'));
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-[hsl(233_45%_11%)] p-12 text-white lg:flex lg:flex-col">
        <div className="[&_rect:first-child]:fill-white/10">
          <Logo />
        </div>
        <div className="relative z-10 mt-auto max-w-md pb-24">
          <h1 className="font-display text-[2.75rem] font-bold leading-[1.05] tracking-tight">
            Three organisations. One place to run every project.
          </h1>
          <ul className="mt-10 space-y-4">
            {ORGS.map((org) => (
              <li key={org.slug} className="flex items-center gap-3">
                <OrgGlyph organisation={org.slug} size="md" />
                <div>
                  <p className="font-semibold">{org.name}</p>
                  <p className="text-sm text-white/60">{ORG_THEMES[org.slug].tagline}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <LoadBars />
      </section>

      {/* Form */}
      <section className="relative flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="lg:invisible">
            <Logo />
          </div>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h2 className="text-3xl font-bold">Log in</h2>
          <p className="mt-2 text-muted-foreground">Welcome to Overload. Use the email and password for your account.</p>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5">
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {formError}
              </div>
            )}

            <Field label="Email" htmlFor="email" error={errors.email?.message}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="you@company.com"
                aria-invalid={Boolean(errors.email)}
                {...register('email')}
              />
            </Field>

            <Field label="Password" htmlFor="password" error={errors.password?.message}>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="pr-10"
                  aria-invalid={Boolean(errors.password)}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="focus-ring absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              {isSubmitting ? 'Logging in…' : 'Log in'}
            </Button>
          </form>

          <p className="mt-8 text-sm text-muted-foreground">
            No account yet? Ask an admin to send you an invitation by email.
          </p>
        </div>
      </section>
    </div>
  );
}
