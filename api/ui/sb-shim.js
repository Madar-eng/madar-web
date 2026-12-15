// بديل صغير لـ supabase-js: نفس شكل النداءات اللي في admin-ledger/billing/month، بس بتروح لـ /api على Cloudflare.
// أي نداء مش معروف = خطأ (مفيش قراءة أو كتابة عامة على الجداول).
(() => {
  async function rpc(name, args) {
    try {
      const r = await fetch('/api/rpc/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args || {}), credentials: 'same-origin' });
      if (r.status === 403) return { data: null, error: { message: 'forbidden' } };
      const j = await r.json().catch(() => ({ error: 'internal' }));
      return j.error ? { data: null, error: { message: j.error } } : { data: j.data ?? null, error: null };
    } catch (e) { return { data: null, error: { message: 'network: ' + (e.message || e) } }; }
  }
  const bad = () => Promise.resolve({ data: null, error: { message: 'not_available' } });

  class Q {
    constructor(t) { this.t = t; this.op = 'select'; this.f = {}; this.lim = null; }
    select(cols) { if (this.op === 'select') this.cols = cols; else this.ret = true; return this; }
    insert(v) { this.op = 'insert'; this.v = v; return this; }
    update(v) { this.op = 'update'; this.v = v; return this; }
    upsert(v) { this.op = 'upsert'; this.v = v; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(k, v) { this.f[k] = v; return this; }
    not(k, o, v) { this.f['not.' + k] = [o, v]; return this; }
    is(k, v) { this.f['is.' + k] = v; return this; }
    order() { return this; }
    limit(n) { this.lim = n; return this; }
    single() { this.one = true; return this; }
    then(res, rej) { return this.run().then(res, rej); }
    async run() {
      const { t, op, f, v } = this;
      if (t === 'students' && op === 'select') return rpc('students_list');
      if (t === 'students' && op === 'insert') return rpc('student_create', v).then(r => (r.error ? r : { data: { id: r.data.id }, error: null }));
      if (t === 'students' && op === 'update' && f.id && !('user_id' in v)) return rpc('student_update', { id: f.id, values: v });
      if (t === 'class_sessions' && op === 'select') return rpc('recent_sessions', { limit: this.lim || 40 });
      if (t === 'session_attendance' && op === 'select' && f.session_id) return rpc('session_attendance', { session_id: f.session_id });
      if (t === 'session_attendance' && op === 'select' && f.student_id && f['s.group_id'])
        return rpc('member_has_sessions', { group_id: f['s.group_id'], student_id: f.student_id }).then(r => (r.error ? r : { data: r.data ? [{}] : [], error: null }));
      if (t === 'class_groups' && op === 'insert') return rpc('group_create', v);
      if (t === 'class_groups' && op === 'update' && f.id) return rpc('group_update', { id: f.id, values: v });
      if (t === 'group_members' && op === 'upsert') return rpc('member_upsert', v);
      if (t === 'group_members' && op === 'update' && f.group_id && f.student_id) return rpc('member_update', { group_id: f.group_id, student_id: f.student_id, values: v });
      if (t === 'group_members' && op === 'delete' && f.group_id && f.student_id) return rpc('member_delete', { group_id: f.group_id, student_id: f.student_id });
      if (t === 'billing_periods' && op === 'select') return rpc('closed_periods', { limit: this.lim || 12 });
      return bad();
    }
  }
  window.sb = {
    rpc,
    from: t => new Q(t),
    storage: { from: () => ({ createSignedUrl: async p => ({ data: { signedUrl: '/api/' + p }, error: null }), upload: bad }) },
  };
})();
