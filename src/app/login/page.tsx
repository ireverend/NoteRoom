import { LoginForm } from '@/components/LoginForm';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const params = await searchParams;
  const accountDeleted = params.deleted === '1';

  return <LoginForm accountDeleted={accountDeleted} />;
}
