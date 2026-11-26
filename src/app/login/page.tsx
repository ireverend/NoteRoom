import { LoginForm } from '@/components/LoginForm';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string; reset?: string }>;
}) {
  const params = await searchParams;
  const accountDeleted = params.deleted === '1';
  const passwordReset = params.reset === '1';

  return (
    <LoginForm
      accountDeleted={accountDeleted}
      passwordReset={passwordReset}
    />
  );
}
