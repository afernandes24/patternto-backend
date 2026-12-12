# Polskie maile Supabase (PatternTo)

Wklej w **Supabase → Authentication → Emails → Templates**. Otwórz plik w Notatniku, skopiuj całość i wklej jako treść (Body).

| Szablon w Supabase | Temat (Subject) | Plik |
|---|---|---|
| Confirm sign up | Potwierdź adres e-mail – PatternTo | `email-templates/confirm.html` |
| Reset password | Ustaw nowe hasło – PatternTo | `email-templates/reset.html` |
| Change email address | Potwierdź nowy adres e-mail – PatternTo | `email-templates/email-change.html` |

Linki prowadzą do `/auth/callback?token_hash=…`, więc działają także wtedy, gdy klient otworzy maila na innym urządzeniu niż to, na którym zakładał konto. Wymaga ustawienia **Site URL** na adres sklepu (Authentication → URL Configuration).

**Ważne:** wbudowana poczta Supabase wysyła tylko kilka maili na godzinę. Po weryfikacji domeny w Resend ustaw w Supabase własny SMTP: **Authentication → Emails → SMTP Settings** – host `smtp.resend.com`, port `465`, użytkownik `resend`, hasło = klucz API z Resend, nadawca = adres z Twojej domeny.
