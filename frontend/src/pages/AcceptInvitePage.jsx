import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, CheckCircle2, LogOut, MailX } from 'lucide-react';
import { invitationsApi } from '@/api/invitations';
import { useAuth } from '@/context/AuthContext';
import { homeFor } from '@/routes/guards';
import { orgVars } from '@/lib/constants';
import { formatDate, getErrorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/field';
import { Logo, OrgGlyph } from '@/components/common/Brand';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Skeleton } from '@/components/ui/skeleton';

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: 'Passwords don’t match', path: ['confirm'] });

const loginSchema = z.object({ password: z.string().min(1, 'Enter your password') });

function FormError({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      {message}
    </div>
  );
}

function RegisterForm({ token, invitation, onDone }) {
  const { setSession } = useAuth();
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(registerSchema), defaultValues: { name: '', password: '', confirm: '' } });

  const onSubmit = async ({ name, password }) => {
    setError('');
    try {
      // Create the account only (the emailed link proves the address); accepting is the next, explicit step.
      const { token: jwt, user } = await invitationsApi.register(token, { name, password, accept: false });
      setSession(jwt, user);
      onDone(user);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create your account'));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <FormError message={error} />
      <Field label="Email" htmlFor="inv-email" hint="The invitation is tied to this address.">
        <Input id="inv-email" value={invitation.email} readOnly disabled />
      </Field>
      <Field label="Your name" htmlFor="inv-name" error={errors.name?.message} required>
        <Input id="inv-name" autoFocus autoComplete="name" aria-invalid={Boolean(errors.name)} {...register('name')} />
      </Field>
      <Field label="Choose a password" htmlFor="inv-pass" error={errors.password?.message} hint="At least 8 characters." required>
        <Input id="inv-pass" type="password" autoComplete="new-password" aria-invalid={Boolean(errors.password)} {...register('password')} />
      </Field>
      <Field label="Confirm password" htmlFor="inv-confirm" error={errors.confirm?.message} required>
        <Input id="inv-confirm" type="password" autoComplete="new-password" aria-invalid={Boolean(errors.confirm)} {...register('confirm')} />
      </Field>
      <Button type="submit" size="lg" variant="org" className="w-full" loading={isSubmitting}>
        Create account
      </Button>
      <p className="text-center text-xs text-muted-foreground">You’ll review and accept the invitation on the next step.</p>
    </form>
  );
}

function LoginThenAccept({ invitation, onLoggedIn }) {
  const { login } = useAuth();
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { password: '' } });

  const onSubmit = async ({ password }) => {
    setError('');
    try {
      await login(invitation.email, password);
      await onLoggedIn();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not log in'));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <FormError message={error} />
      <p className="text-sm text-muted-foreground">You already have an Overload account. Log in to accept.</p>
      <Field label="Email" htmlFor="inv-email">
        <Input id="inv-email" value={invitation.email} readOnly disabled />
      </Field>
      <Field label="Password" htmlFor="inv-pass" error={errors.password?.message}>
        <Input id="inv-pass" type="password" autoFocus autoComplete="current-password" aria-invalid={Boolean(errors.password)} {...register('password')} />
      </Field>
      <Button type="submit" size="lg" variant="org" className="w-full" loading={isSubmitting}>
        Log in and accept
      </Button>
    </form>
  );
}

export default function AcceptInvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { status, user, refresh, logout } = useAuth();
  const [acceptError, setAcceptError] = useState('');
  const [accepting, setAccepting] = useState(false);

  const { data: invitation, error, isLoading } = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => invitationsApi.preview(token),
    retry: false,
    staleTime: Infinity,
  });

  useEffect(() => {
    document.title = invitation ? `Join ${invitation.organisation?.name} · Overload` : 'Invitation · Overload';
    return () => {
      document.title = 'Overload · Projects';
    };
  }, [invitation]);

  const finish = (me) => {
    const slug = invitation?.organisation?.slug;
    const isAdmin = me?.memberships?.some((m) => m.role === 'admin');
    navigate(isAdmin && slug ? `/admin?org=${slug}` : homeFor(me), { replace: true });
  };

  const accept = async () => {
    setAccepting(true);
    setAcceptError('');
    try {
      await invitationsApi.accept(token);
      finish(await refresh());
    } catch (err) {
      setAcceptError(getErrorMessage(err, 'Could not accept the invitation'));
    } finally {
      setAccepting(false);
    }
  };

  const sameUser = status === 'authenticated' && user?.email === invitation?.email;
  const otherUser = status === 'authenticated' && invitation && user?.email !== invitation.email;

  let body;
  if (isLoading || status === 'loading') {
    body = (
      <div className="space-y-3">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  } else if (error) {
    body = (
      <div className="text-center">
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <MailX className="size-6" />
        </span>
        <h1 className="text-2xl font-bold">This invitation can’t be used</h1>
        <p className="mt-2 text-muted-foreground">{getErrorMessage(error, 'The link is not valid.')}</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to={status === 'authenticated' ? '/' : '/login'}>{status === 'authenticated' ? 'Go to Overload' : 'Go to log in'}</Link>
        </Button>
      </div>
    );
  } else if (invitation) {
    body = (
      <div className="space-y-6" style={orgVars(invitation.organisation)}>
        <div className="flex items-start gap-4">
          <OrgGlyph organisation={invitation.organisation} size="lg" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">Join {invitation.organisation?.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {invitation.invitedBy?.name || 'An admin'} invited you as {invitation.role === 'admin' ? 'an admin' : 'a member'}
              {invitation.projects?.length
                ? ` with access to ${invitation.projects.map((p) => p.name).join(', ')}${invitation.projectRole === 'admin' ? ' as a project admin' : ''}`
                : ''}
              .
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Expires {formatDate(invitation.expiresAt, "d MMM yyyy 'at' HH:mm")}</p>
          </div>
        </div>

        {sameUser ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{user.email}</span>. Accept to join {invitation.organisation?.name}
              {invitation.projects?.length ? ' and its projects listed above' : ''}.
            </p>
            <FormError message={acceptError} />
            <Button size="lg" variant="org" className="w-full" onClick={accept} loading={accepting}>
              <CheckCircle2 />
              Accept invitation
            </Button>
          </div>
        ) : otherUser ? (
          <div className="space-y-3">
            <p className="rounded-lg border bg-muted/50 px-3 py-2.5 text-sm">
              This invitation is for <span className="font-medium">{invitation.email}</span>, but you’re logged in as{' '}
              <span className="font-medium">{user.email}</span>. Log out, then open the link again.
            </p>
            <Button variant="outline" className="w-full" onClick={() => logout()}>
              <LogOut />
              Log out
            </Button>
          </div>
        ) : invitation.accountExists ? (
          <LoginThenAccept invitation={invitation} onLoggedIn={accept} />
        ) : (
          <RegisterForm token={token} invitation={invitation} onDone={() => {}} />
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background px-6 py-8 sm:px-10">
      <div className="flex items-center justify-between">
        <Logo />
        <ThemeToggle />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
        <div className="rounded-2xl border bg-card p-6 shadow-soft sm:p-8">{body}</div>
      </div>
    </div>
  );
}
