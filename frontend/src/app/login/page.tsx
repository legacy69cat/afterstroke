"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api, saveSession, TokenPair } from "@/lib/api";
import { Button, Field, InlineNotice } from "@/components/ui";

const demoUser = { email: "patient@rehabbridge.example.com", password: "PatientDemo123!" };
const demoTokens: TokenPair = {
  access_token: "demo-local-access-token",
  refresh_token: "demo-local-refresh-token",
  user: {
    id: "demo-user",
    email: demoUser.email,
    full_name: "Пользователь RehabBridge",
    role: "patient",
    patient_id: "demo-user"
  }
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(demoUser.email);
  const [password, setPassword] = useState(demoUser.password);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const tokens = await api<TokenPair>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      saveSession(tokens);
      router.push("/app");
    } catch (caught) {
      if (email === demoUser.email && password === demoUser.password) {
        saveSession(demoTokens);
        router.push("/app");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Не удалось войти");
    } finally {
      setLoading(false);
    }
  }

  function applyDemo() {
    setEmail(demoUser.email);
    setPassword(demoUser.password);
  }

  return (
    <main id="main" className="auth-layout auth-layout--personal">
      <div className="personal-login">
        <header className="personal-login__header">
          <div className="personal-login__brandline">
            <div className="brand brand--institutional" aria-label="RehabBridge">
              <span className="brand-word">RehabBridge</span>
            </div>
            <p>Домашняя реабилитация с упражнениями для движения и речи</p>
          </div>
          <span className="personal-login__support">Поддержка: support@rehabbridge.local</span>
        </header>

        <section className="personal-login__main" aria-labelledby="login-title">
          <div className="personal-login__form">
            <div>
              <h1 id="login-title">Вход</h1>
              <p>Войдите, чтобы продолжить самостоятельные упражнения и отслеживание прогресса.</p>
            </div>
            {error && <InlineNotice tone="danger">{error}</InlineNotice>}
            <form className="auth-form" onSubmit={submit}>
              <Field label="Email" name="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
              <Field label="Пароль" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <Button type="submit" loading={loading}>Войти</Button>
            </form>
            <div className="personal-login__links">
              <button type="button" className="text-button">Создать аккаунт</button>
              <button type="button" className="text-button" onClick={applyDemo}>Тестовый вход пользователя</button>
            </div>
          </div>

          <aside className="personal-login__note">
            <h2>Сервис домашней практики</h2>
            <dl>
              <div>
                <dt>План на день</dt>
                <dd>Короткие упражнения для движения и речи.</dd>
              </div>
              <div>
                <dt>Личная точка отсчёта</dt>
                <dd>Прогресс сравнивается только с вашими прежними результатами.</dd>
              </div>
              <div>
                <dt>Безопасность</dt>
                <dd>Остановитесь при боли, сильной усталости или ухудшении состояния.</dd>
              </div>
            </dl>
            <a href="#safety">Когда не стоит использовать сервис</a>
          </aside>
        </section>

        <footer id="safety" className="portal-login__footer">
          <span>Если появилась сильная боль, внезапная слабость, ухудшение речи, одышка или потеря сознания — обратитесь за срочной помощью.</span>
        </footer>
      </div>
    </main>
  );
}
