-- D1-databas för anmälningar och nyhetsbrev.
-- Kör: npx wrangler d1 migrations apply hoglidenkyrkan --remote
CREATE TABLE IF NOT EXISTS anmalningar (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,            -- 'bekraftad' | 'vantelista' | 'avbokad'
  namn TEXT NOT NULL,
  epost TEXT NOT NULL,
  telefon TEXT,
  forsamling TEXT,
  specialkost TEXT,
  extra TEXT,                      -- JSON med svar på extra frågor
  skapad TEXT NOT NULL,
  andrad TEXT
);
CREATE INDEX IF NOT EXISTS idx_anm_event ON anmalningar(event, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_anm_unik ON anmalningar(event, epost, namn) WHERE status != 'avbokad';

CREATE TABLE IF NOT EXISTS utskick_logg (
  anmalan_id INTEGER NOT NULL,
  utskick TEXT NOT NULL,
  skickad TEXT NOT NULL,
  PRIMARY KEY (anmalan_id, utskick)
);

CREATE TABLE IF NOT EXISTS nyhetsbrev (
  epost TEXT PRIMARY KEY,
  skapad TEXT NOT NULL
);
