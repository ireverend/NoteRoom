import { VerifyCodeForm } from '@/components/VerifyCodeForm';

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const params = await searchParams;
  const email = typeof params.email === 'string' ? params.email : '';

  return <VerifyCodeForm initialEmail={email} />;
}
