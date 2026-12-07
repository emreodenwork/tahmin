import LoginForm from "./LoginForm";

export const metadata = { title: "Giriş · Üst Akıl" };

export default async function Giris({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return <LoginForm reason={e} />;
}
