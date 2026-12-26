import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase.js';

const money = value => new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL', maximumFractionDigits: 2 }).format(value || 0);
const normalize = value => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');

export default function Registro({ onBack, globalCycleId, onGlobalCycleChange, profile, currentUserId }) {
  const [cycles, setCycles] = useState([]);
  const [cycleId, setCycleId] = useState(globalCycleId || '');
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [locality, setLocality] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadData(preferredCycle = cycleId || globalCycleId) {
    setLoading(true);
    setError('');
    setNotice('');
    const cycleResult = await supabase.from('ciclos_escolares').select('id, anio, estado').order('anio', { ascending: false });
    if (cycleResult.error) {
      setError('No se pudieron cargar los años escolares.');
      setLoading(false);
      return;
    }
    const availableCycles = cycleResult.data || [];
    setCycles(availableCycles);
    const selected = availableCycles.find(item => item.id === preferredCycle)
      || availableCycles.find(item => item.anio === 2026)
      || availableCycles[0];
    if (!selected) {
      setRows([]);
      setError('Todavía no hay un año escolar configurado.');
      setLoading(false);
      return;
    }
    setCycleId(selected.id);

    const [enrollmentResult, participantResult, churchResult, feeResult, paymentResult, checkinResult] = await Promise.all([
      supabase.from('inscripciones').select('id, participante_id, ciclo_id, tipo_inscripcion, estado').eq('ciclo_id', selected.id).neq('estado', 'retirado'),
      supabase.from('participantes').select('id, nombre_completo, codigo, iglesia_id, activo, tipo_participante'),
      supabase.from('iglesias').select('id, nombre').order('nombre'),
      supabase.from('cuotas_inscripcion').select('id, inscripcion_id, monto_final'),
      supabase.from('pagos_cuotas').select('cuota_inscripcion_id, monto'),
      supabase.from('registros_recepcion').select('id, ciclo_id, participante_id, llego, fecha_hora_llegada, formulario_firmado').eq('ciclo_id', selected.id),
    ]);
    const failed = [enrollmentResult, participantResult, churchResult, feeResult, paymentResult, checkinResult].find(result => result.error);
    if (failed) {
      setError('No se pudo cargar toda la información de Registro. Verifica los permisos de las tablas y vuelve a intentar.');
      setLoading(false);
      return;
    }
    const people = new Map((participantResult.data || []).map(person => [person.id, person]));
    const churches = new Map((churchResult.data || []).map(church => [church.id, church.nombre]));
    const fees = new Map((feeResult.data || []).map(fee => [fee.inscripcion_id, fee]));
    const paid = new Map();
    (paymentResult.data || []).forEach(payment => paid.set(payment.cuota_inscripcion_id, (paid.get(payment.cuota_inscripcion_id) || 0) + Number(payment.monto || 0)));
    const checkins = new Map((checkinResult.data || []).map(item => [item.participante_id, item]));
    const uniquePeople = new Map();
    (enrollmentResult.data || []).forEach(enrollment => {
      const person = people.get(enrollment.participante_id);
      if (!person || uniquePeople.has(person.id)) return;
      const fee = fees.get(enrollment.id);
      const paidAmount = fee ? (paid.get(fee.id) || 0) : 0;
      const balance = fee ? Math.max(0, Number(fee.monto_final || 0) - paidAmount) : null;
      uniquePeople.set(person.id, {
        ...person,
        iglesia: churches.get(person.iglesia_id) || 'Sin iglesia asignada',
        tipo: enrollment.tipo_inscripcion || person.tipo_participante,
        saldo: balance,
        cuotaRegistrada: Boolean(fee),
        registro: checkins.get(person.id) || null,
      });
    });
    setRows([...uniquePeople.values()].sort((a, b) => a.iglesia.localeCompare(b.iglesia, 'es') || a.nombre_completo.localeCompare(b.nombre_completo, 'es')));
    setLoading(false);
  }

  useEffect(() => { loadData(globalCycleId || ''); }, []);
  useEffect(() => {
    if (globalCycleId && globalCycleId !== cycleId) {
      setCycleId(globalCycleId);
      loadData(globalCycleId);
    }
  }, [globalCycleId]);

  async function saveCheckin(person, changes) {
    if (!cycleId || savingId) return;
    setSavingId(person.id);
    setError('');
    setNotice('');
    const current = person.registro || {};
    const payload = {
      ciclo_id: cycleId,
      participante_id: person.id,
      llego: changes.llego ?? current.llego ?? true,
      fecha_hora_llegada: changes.llego === false ? null : (current.fecha_hora_llegada || new Date().toISOString()),
      formulario_firmado: changes.formulario_firmado ?? current.formulario_firmado ?? false,
      registrado_por: currentUserId || null,
      updated_at: new Date().toISOString(),
    };
    const result = await supabase.from('registros_recepcion').upsert(payload, { onConflict: 'ciclo_id,participante_id' }).select('id, ciclo_id, participante_id, llego, fecha_hora_llegada, formulario_firmado').single();
    if (result.error) {
      setError('No se pudo guardar el registro. Comprueba tu conexión y vuelve a intentarlo.');
    } else {
      setRows(currentRows => currentRows.map(row => row.id === person.id ? { ...row, registro: result.data } : row));
      setNotice('Registro actualizado.');
    }
    setSavingId('');
  }

  const localities = useMemo(() => [...new Set(rows.map(row => row.iglesia))].sort((a, b) => a.localeCompare(b, 'es')), [rows]);
  const filtered = useMemo(() => rows.filter(row =>
    (!search || normalize(row.nombre_completo).includes(normalize(search)) || normalize(row.codigo).includes(normalize(search))) &&
    (!locality || row.iglesia === locality)
  ), [rows, search, locality]);
  const arrived = rows.filter(row => Boolean(row.registro?.llego)).length;
  const signed = rows.filter(row => row.registro?.llego && row.registro?.formulario_firmado).length;
  const missingForms = arrived - signed;

  if (profile?.rol !== 'coordinacion_general') {
    return <section className="work-section"><button className="back-button" type="button" onClick={onBack}>← Volver a módulos</button><p className="auth-error">Este módulo está disponible únicamente para Coordinación General.</p></section>;
  }

  return (
    <section className="work-section registration-section">
      <button className="back-button" type="button" onClick={onBack}>← Volver a módulos</button>
      <div className="section-heading">
        <div><p className="eyebrow">RECEPCIÓN DE PARTICIPANTES</p><h2>Registro</h2><p className="work-intro">Confirma la llegada y la entrega del formulario firmado. Después, Finanzas revisará el saldo pendiente.</p></div>
        <span className="module-count">{rows.length} inscritos</span>
      </div>
      <div className="registration-year">
        <label htmlFor="registration-cycle">Año</label>
        <select id="registration-cycle" value={cycleId} onChange={event => { setCycleId(event.target.value); onGlobalCycleChange?.(event.target.value); loadData(event.target.value); }}>
          {cycles.map(cycle => <option key={cycle.id} value={cycle.id}>{cycle.anio}</option>)}
        </select>
      </div>
      <div className="registration-summary">
        <article><span>Inscritos</span><strong>{rows.length}</strong></article>
        <article><span>Han llegado</span><strong>{arrived}</strong></article>
        <article><span>Formularios entregados</span><strong>{signed}</strong></article>
        <article><span>Formularios pendientes</span><strong>{missingForms}</strong></article>
      </div>
      <div className="finance-toolbar registration-filters">
        <label htmlFor="registration-search">Buscar</label>
        <input id="registration-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre del participante" />
        <label htmlFor="registration-locality">Iglesia</label>
        <select id="registration-locality" value={locality} onChange={event => setLocality(event.target.value)}>
          <option value="">Todas</option>
          {localities.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <button className="text-button" type="button" onClick={() => { setSearch(''); setLocality(''); }} disabled={!search && !locality}>Limpiar filtros</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p className="auth-success" role="status">{notice}</p>}
      {loading ? <p className="empty-state">Cargando participantes…</p> : filtered.length === 0 ? (
        <p className="empty-state">{rows.length ? 'No hay participantes que coincidan con la búsqueda.' : 'No hay inscripciones activas para este año.'}</p>
      ) : (
        <div className="registration-list">
          {filtered.map(person => {
            const arrivedNow = Boolean(person.registro?.llego);
            const formSigned = Boolean(person.registro?.formulario_firmado);
            return (
              <article className="registration-row" key={person.id}>
                <div className="registration-person">
                  <strong>{person.nombre_completo}</strong>
                  <span>{person.iglesia}{person.codigo ? ` · ${person.codigo}` : ''}</span>
                  <small>{({ joven: 'Joven', servidor: 'Servidor', entrenante: 'Entrenante', mensajero: 'Mensajero', cocina: 'Cocina' })[person.tipo] || 'Participante'}</small>
                </div>
                <div className="registration-arrival-actions" aria-label={`Confirmar asistencia de ${person.nombre_completo}`}>
                  <button className={`registration-arrival-button ${arrivedNow ? 'is-arrived' : ''}`} type="button" disabled={savingId === person.id || (arrivedNow && person.registro?.llego === true)} onClick={() => saveCheckin(person, { llego: true })}>
                    {savingId === person.id ? 'Guardando…' : '✓ Llegó'}
                  </button>
                  <button className={`registration-arrival-button registration-not-arrived ${person.registro && !person.registro.llego ? 'is-not-arrived' : ''}`} type="button" disabled={savingId === person.id || Boolean(person.registro && person.registro.llego === false)} onClick={() => saveCheckin(person, { llego: false })}>
                    {savingId === person.id ? 'Guardando…' : 'No llegó'}
                  </button>
                  {!person.registro && <small className="registration-pending">Pendiente</small>}
                </div>
                <label className="registration-check">
                  <input type="checkbox" checked={formSigned} disabled={!arrivedNow || savingId === person.id} onChange={event => saveCheckin(person, { formulario_firmado: event.target.checked })} />
                  <span>Formulario firmado</span>
                </label>
                <div className="registration-finance">
                  <small>Saldo</small>
                  <strong className={person.saldo > 0 ? 'registration-debt' : 'registration-clear'}>{person.cuotaRegistrada ? money(person.saldo) : 'Sin cuota'}</strong>
                  <small>{person.cuotaRegistrada ? (person.saldo > 0 ? 'Pendiente de Finanzas' : 'Sin saldo pendiente') : 'Revisar en Finanzas'}</small>
                </div>
                {arrivedNow && person.registro?.fecha_hora_llegada && <time className="registration-time">{new Date(person.registro.fecha_hora_llegada).toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })}</time>}
                {savingId === person.id && <small className="registration-saving">Guardando…</small>}
              </article>
            );
          })}
        </div>
      )}
      <p className="enrollment-note">La llegada y el formulario firmado se guardan por separado. Tener un saldo pendiente no impide registrar la asistencia.</p>
    </section>
  );
}
