import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LogoFull } from "@/components/Logo";
import { useLang } from "@/i18n";
import { unlockSite } from "@/lib/site-lock.functions";

export function SiteLockScreen() {
  const { t } = useLang();
  const unlock = useServerFn(unlockSite);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrongCode, setWrongCode] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setWrongCode(false);
    try {
      const result = await unlock({ data: { code } });
      if (result.ok) {
        window.location.reload();
        return;
      }
      setWrongCode(true);
    } catch {
      setWrongCode(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10 text-foreground">
      <div className="w-full max-w-sm text-center">
        <LogoFull className="mx-auto mb-8 h-auto w-[120px] text-foreground" />
        <h1 className="text-3xl font-bold">{t("lock.title")}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t("lock.body")}</p>
        <form onSubmit={onSubmit} className="mt-8 space-y-3">
          <input
            className="input-field text-center uppercase"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            placeholder={t("lock.code")}
            aria-label={t("lock.code")}
            aria-invalid={wrongCode}
          />
          <button type="submit" className="cta-button disabled:opacity-60" disabled={busy}>
            {t("lock.enter")}
          </button>
          {wrongCode && <p className="text-sm text-destructive">{t("lock.wrongCode")}</p>}
        </form>
        <p className="mt-8 text-xs text-muted-foreground">
          <Link to="/privacy-policy" className="hover:text-foreground">{t("privacy.title")}</Link>
          <span className="mx-2">·</span>
          <Link to="/terms" className="hover:text-foreground">{t("terms.title")}</Link>
        </p>
      </div>
    </main>
  );
}
