// قاعدة SQLite محلية (node:sqlite) بنفس واجهة الـ Durable Object، للاختبارات وتجربة ديسمبر على الجهاز.
import { DatabaseSync } from 'node:sqlite';
import { type TxDb, migrate, call } from '../src/rpc.ts';

export function nodeDb(file = ':memory:'): TxDb {
  const db = new DatabaseSync(file);
  db.exec('pragma foreign_keys = on');
  let depth = 0;
  return {
    all: (sql, ...a) => db.prepare(sql).all(...(a as any[])).map(r => ({ ...r })),
    run: (sql, ...a) => { db.prepare(sql).run(...(a as any[])); },
    tx<T>(fn: () => T): T {
      const sp = 'sp' + depth++;
      db.exec(`savepoint ${sp}`);
      try { const r = fn(); db.exec(`release ${sp}`); return r; }
      catch (e) { db.exec(`rollback to ${sp}`); db.exec(`release ${sp}`); throw e; }
      finally { depth--; }
    },
  };
}

// زي pg_temp في test_billing.sql
export function harness(opts: { staging?: boolean } = {}) {
  const db = nodeDb();
  migrate(db);
  const rpc = (name: string, args: any = {}) => call(db, 'admin@test', name, args, { staging: opts.staging ?? true });
  const fails = (name: string, args: any, code: string) => {
    try { rpc(name, args); return false; } catch (e: any) { if (e.code !== code) console.log('got:', e.code ?? e.message); return e.code === code; }
  };
  const today = (d: string) => db.run('update config set today_override = ? where id = 1', d);
  const id = (p: string, n: number) => `${p}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const st = (n: number) => id('51', n), gr = (n: number) => id('52', n), se = (n: number) => id('53', n);
  const bal = (n: number) => (rpc('billing_student', { p_student: st(n) }) as any).balance;
  return { db, rpc, fails, today, st, gr, se, bal };
}
