import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { isSupabaseConfigured, supabase } from './lib/supabase.js';
import Registro from './Registro.jsx';

const modules = [
  { number: '01', title: 'Iglesias', description: 'Registro y consulta de iglesias participantes.' },
  { number: '02', title: 'Participantes', description: 'Datos y seguimiento de cada participante.' },
  { number: '03', title: 'Inscripciones', description: 'Inscripciones, niveles y estado de participación.' },
  { number: '04', title: 'Registro', description: 'Recepción, asistencia y formularios firmados.' },
  { number: '05', title: 'Finanzas', description: 'Inscripciones, ofrendas, ingresos y gastos.' },
  { number: '06', title: 'Grupos de estudio', description: 'Organización de grupos por nivel y sexo.' },
  { number: '07', title: 'Cabañas', description: 'Alojamiento por grupos y asignaciones familiares.' },
  { number: '08', title: 'Administración de usuarios', description: 'Cuentas, perfiles y permisos de acceso.' },
  { number: '09', title: 'Reportes', description: 'Consultas y resúmenes para coordinación.' },
  { number: '10', title: 'Niños', description: 'Registro independiente de niños de las familias.' },
];

function formatLevelName(value) {
  const key = String(value || '').trim().toLocaleLowerCase('es');
  if (key === 'la vida') return 'La Vida';
  if (key === 'los dos espíritus') return 'Los Dos Espíritus';
  return value || '';
}

function formatParticipantType(value) {
  const labels = { joven: 'Joven', servidor: 'Servidor', entrenante: 'Entrenante', mensajero: 'Mensajero', cocina: 'Cocina' };
  return labels[value] || value || '—';
}

function getCycleDates(startDate, endDate) {
  if (!startDate || !endDate) return [];
  const dates = [];
  const current = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (current <= end) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

function formatCycleDate(dateString) {
  return new Date(`${dateString}T00:00:00Z`).toLocaleDateString('es-HN', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  });
}

function calculateAge(dateString) {
  if (!dateString) return null;
  const today = new Date();
  const birthDate = new Date(dateString + 'T00:00:00');
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();
  if (monthDifference < 0 || (monthDifference === 0 && today.getDate() < birthDate.getDate())) age -= 1;
  return age >= 0 ? age : null;
}



function GruposEstudio({ onBack, globalCycleId, onGlobalCycleChange, canEdit = true }) {
  const [cycles, setCycles] = useState([]);
  const [levels, setLevels] = useState([]);
  const [groups, setGroups] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [cycleId, setCycleId] = useState('');
  const [newLevelId, setNewLevelId] = useState('');
  const [newSex, setNewSex] = useState('F');
  const [memberSelections, setMemberSelections] = useState({});
  const [memberPicker, setMemberPicker] = useState({});
  const [memberSearch, setMemberSearch] = useState({});
  const [movingServer, setMovingServer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [restoreScrollY, setRestoreScrollY] = useState(null);
  const [groupSearch, setGroupSearch] = useState('');
  const [appliedGroupSearch, setAppliedGroupSearch] = useState('');


  async function loadData() {
    setLoading(true);
    setError('');
    const [cycleResult, levelResult, groupResult, peopleResult, enrollmentResult, churchResult] = await Promise.all([
      supabase.from('ciclos_escolares').select('id,anio,estado').order('anio',{ascending:false}),
      supabase.from('niveles').select('id,numero,nombre').order('numero'),
      supabase.from('grupos_estudio').select('id,ciclo_id,nivel_id,nivel_numero,nivel_nombre,sexo,nombre,numero,historico,grupo_estudio_integrantes(id,participante_id,nombre_integrante,tipo_integrante)').order('nivel_numero').order('sexo').order('numero'),
      supabase.from('participantes').select('id,nombre_completo,sexo,activo,fecha_nacimiento,iglesia_id,tipo_participante,necesita_libro,anio_escolar,sistema_educativo'),
      supabase.from('inscripciones').select('id,participante_id,ciclo_id,nivel_id,estado,tipo_inscripcion'),
      supabase.from('iglesias').select('id,nombre')
    ]);
    const failed = [cycleResult,levelResult,groupResult,peopleResult,enrollmentResult,churchResult].find(x => x.error);
    if (failed) {
      setError('No se pudieron cargar los grupos. Verifica los permisos y vuelve a intentarlo.');
    } else {
      setCycles(cycleResult.data || []);
      setLevels(levelResult.data || []);
      setGroups(groupResult.data || []);
      const churchNames = new Map((churchResult.data || []).map(church => [church.id, church.nombre]));
      setParticipants((peopleResult.data || []).map(person => ({
        ...person,
        iglesia: churchNames.get(person.iglesia_id) || 'Sin iglesia asignada'
      })));
      setEnrollments(enrollmentResult.data || []);
      const defaultCycle = (cycleResult.data || []).find(x => x.anio === 2026) || (cycleResult.data || [])[0];
      setCycleId(current => globalCycleId || current || defaultCycle?.id || '');
      setNewLevelId(current => current || (levelResult.data || [])[0]?.id || '');
    }
    setLoading(false);
  }

  useEffect(() => { loadData(); }, []);
  useEffect(() => {
    if (!loading && restoreScrollY !== null) {
      window.scrollTo({ top: restoreScrollY, behavior: 'auto' });
      setRestoreScrollY(null);
    }
  }, [loading, restoreScrollY]);
  useEffect(() => { if (globalCycleId && globalCycleId !== cycleId) setCycleId(globalCycleId); }, [globalCycleId]);

  const selectedCycle = cycles.find(x => x.id === cycleId);
  const activeCycleParticipantIds = new Set(enrollments.filter(item => item.ciclo_id === cycleId && item.estado !== 'retirado').map(item => item.participante_id));
  const cycleGroups = groups.filter(x => x.ciclo_id === cycleId).map(group => ({
    ...group,
    grupo_estudio_integrantes: (group.grupo_estudio_integrantes || []).filter(member => activeCycleParticipantIds.has(member.participante_id))
  }));
  const orderedGroups = [...cycleGroups].sort((a,b) => a.nivel_numero-b.nivel_numero || a.sexo.localeCompare(b.sexo) || a.numero-b.numero);
  const groupsByLevel = levels.map(level => ({ ...level, groups: orderedGroups.filter(group => group.nivel_id === level.id) })).filter(level => level.groups.length);
  const normalizedGroupSearch = appliedGroupSearch.trim().toLocaleLowerCase('es');
  const filteredGroupsByLevel = groupsByLevel.map(levelGroup => ({
    ...levelGroup,
    groups: levelGroup.groups.filter(group => {
      if (!normalizedGroupSearch) return true;
      const searchable = [
        group.nombre, group.numero, group.nivel_numero, group.nivel_nombre,
        group.sexo === 'F' ? 'hermanas' : 'hermanos',
        ...(group.grupo_estudio_integrantes || []).map(member => member.nombre_integrante)
      ].join(' ').toLocaleLowerCase('es');
      return searchable.includes(normalizedGroupSearch);
    })
  })).filter(levelGroup => levelGroup.groups.length);
  const candidatesFor = group => {
    // Una persona asignada a cualquier grupo del año deja de estar disponible
    // en todos los demás niveles y grupos.
    const assigned = new Set(groups
      .filter(x => x.ciclo_id === group.ciclo_id)
      .flatMap(x => (x.grupo_estudio_integrantes || []).map(m => m.participante_id).filter(Boolean)));

    const eligible = enrollments.filter(e => {
      if (e.ciclo_id !== group.ciclo_id || e.estado === 'retirado' || assigned.has(e.participante_id)) return false;
      if (e.tipo_inscripcion === 'joven') return e.nivel_id === group.nivel_id;
      if (['servidor', 'entrenante'].includes(e.tipo_inscripcion)) {
        // Servidores con libro/nivel: solo en ese nivel.
        // Servidores sin libro/nivel: pueden servir en cualquiera de los seis.
        return e.nivel_id === group.nivel_id || e.nivel_id == null;
      }
      return false;
    });

    // Evita duplicados si una persona tiene más de una inscripción en el año.
    const seen = new Set();
    return eligible.map(e => {
      if (seen.has(e.participante_id)) return null;
      seen.add(e.participante_id);
      const person = participants.find(p => p.id === e.participante_id);
      return person ? { ...person, tipo: e.tipo_inscripcion, inscripcionId: e.id, nivelId: e.nivel_id } : null;
    }).filter(p => p && p.activo !== false && p.sexo === group.sexo && !['cocina', 'mensajero'].includes(p.tipo_participante));
  };

  async function addGroup() {
    const level = levels.find(x => x.id === newLevelId);
    if (!level || !cycleId || selectedCycle?.estado === 'cerrado') return;
    // El número provisional permite insertar sin alterar el orden existente.
    const sameSexGroups = cycleGroups.filter(x => x.sexo === newSex && !x.historico);
    const provisionalNumber = Math.max(0,...sameSexGroups.map(x => Number(x.numero)||0)) + 1;
    setSaving(true);
    setError('');
    setNotice('');
    const result = await supabase.from('grupos_estudio').insert({
      ciclo_id: cycleId, nivel_id: level.id, nivel_numero: level.numero,
      nivel_nombre: formatLevelName(level.nombre), sexo: newSex, nombre: 'Grupo ' + provisionalNumber,
      numero: provisionalNumber, historico: false
    }).select('id').single();

    if (result.error) {
      setError('No se pudo crear el grupo. Actualiza los datos e inténtalo de nuevo.');
      setSaving(false);
      return;
    }

    // Reorganiza toda la secuencia de ese sexo por nivel; los grupos del mismo
    // nivel conservan su orden previo y el nuevo queda al final de ese nivel.
    const refreshed = await supabase.from('grupos_estudio')
      .select('id,nivel_numero,numero')
      .eq('ciclo_id', cycleId).eq('sexo', newSex).eq('historico', false);
    if (refreshed.error) {
      setError('El grupo se creó, pero no se pudo reorganizar la numeración. Pulsa Actualizar e inténtalo de nuevo.');
      setRestoreScrollY(window.scrollY);
      await loadData();
      setSaving(false);
      return;
    }

    const ordered = [...(refreshed.data || [])].sort((a,b) =>
      Number(a.nivel_numero)-Number(b.nivel_numero) ||
      Number(a.numero)-Number(b.numero) ||
      String(a.id).localeCompare(String(b.id))
    );

    // Primero se apartan temporalmente los números actuales para evitar choques
    // si la base de datos exige números únicos durante la renumeración.
    const temporaryUpdates = await Promise.all(ordered.map((group,index) =>
      supabase.from('grupos_estudio')
        .update({numero: 1000000 + index, nombre: '__TEMP_' + group.id})
        .eq('id',group.id)
        .select('id')
        .maybeSingle()
    ));
    if (temporaryUpdates.some(update => update.error || !update.data)) {
      setError('El grupo se creó, pero no se pudo preparar la renumeración. Actualiza e inténtalo de nuevo.');
      setRestoreScrollY(window.scrollY);
      await loadData();
      setSaving(false);
      return;
    }

    // Los nombres también se apartan temporalmente porque existe un índice
    // único por año, nivel, sexo y nombre. Así no chocan al intercambiarse
    // los nombres correlativos de grupos del mismo nivel.
    const countersByLevel = new Map();
    const renumberedGroups = ordered.map((group) => {
      const levelKey = String(group.nivel_numero);
      const nextNumber = (countersByLevel.get(levelKey) || 0) + 1;
      countersByLevel.set(levelKey, nextNumber);
      return { ...group, nextNumber };
    });
    const finalUpdates = await Promise.all(renumberedGroups.map((group) =>
      supabase.from('grupos_estudio')
        .update({numero: group.nextNumber, nombre: 'Grupo ' + group.nextNumber})
        .eq('id',group.id)
        .select('id,numero,nombre')
        .maybeSingle()
    ));
    if (finalUpdates.some(update => update.error || !update.data)) {
      setError('El grupo se creó, pero la renumeración quedó pendiente. Actualiza y vuelve a intentarlo.');
    } else {
      setNotice('Grupo agregado y numeración reorganizada automáticamente por nivel.');
    }
    setRestoreScrollY(window.scrollY);
      await loadData();
    setSaving(false);
  }

  async function deleteGroup(group) {
    const members = group.grupo_estudio_integrantes || [];
    if (!canEdit || group.historico || selectedCycle?.estado === 'cerrado') return;
    if (members.length) {
      setError('Este grupo todavía tiene integrantes. Primero quita a todos los integrantes y luego podrás eliminarlo.');
      return;
    }
    if (!window.confirm(`¿Eliminar ${group.nombre} del Nivel ${group.nivel_numero} · ${formatLevelName(group.nivel_nombre)} (${group.sexo === 'F' ? 'Hermanas' : 'Hermanos'})? Esta acción no se puede deshacer.`)) return;
    setSaving(true);
    setError('');
    setNotice('');
    const removed = await supabase.from('grupos_estudio').delete().eq('id', group.id).eq('ciclo_id', cycleId).select('id').maybeSingle();
    if (removed.error || !removed.data) {
      setError('No se pudo eliminar el grupo. Actualiza los datos e inténtalo de nuevo.');
      setSaving(false);
      return;
    }

    // Recalcula el correlativo del mismo sexo en todos los niveles.
    const refreshed = await supabase.from('grupos_estudio')
      .select('id,nivel_numero,numero')
      .eq('ciclo_id', cycleId).eq('sexo', group.sexo).eq('historico', false);
    if (refreshed.error) {
      setError('El grupo se eliminó, pero no se pudo reorganizar la numeración. Pulsa Actualizar.');
      await loadData();
      setSaving(false);
      return;
    }
    const ordered = [...(refreshed.data || [])].sort((a,b) =>
      Number(a.nivel_numero)-Number(b.nivel_numero) ||
      Number(a.numero)-Number(b.numero) ||
      String(a.id).localeCompare(String(b.id))
    );
    const temporaryUpdates = await Promise.all(ordered.map((item,index) =>
      supabase.from('grupos_estudio').update({numero: 1000000 + index, nombre: '__TEMP_' + item.id})
        .eq('id',item.id).select('id').maybeSingle()
    ));
    if (temporaryUpdates.some(update => update.error || !update.data)) {
      setError('El grupo se eliminó, pero la renumeración quedó pendiente. Pulsa Actualizar.');
      await loadData();
      setSaving(false);
      return;
    }
    const countersByLevel = new Map();
    const renumberedGroups = ordered.map((item) => {
      const levelKey = String(item.nivel_numero);
      const nextNumber = (countersByLevel.get(levelKey) || 0) + 1;
      countersByLevel.set(levelKey, nextNumber);
      return { ...item, nextNumber };
    });
    const finalUpdates = await Promise.all(renumberedGroups.map((item) =>
      supabase.from('grupos_estudio').update({numero: item.nextNumber, nombre: 'Grupo ' + item.nextNumber})
        .eq('id',item.id).select('id').maybeSingle()
    ));
    if (finalUpdates.some(update => update.error || !update.data)) {
      setError('El grupo se eliminó, pero la renumeración quedó pendiente. Pulsa Actualizar.');
    } else {
      setNotice('Grupo eliminado y correlativo reorganizado automáticamente.');
    }
    await loadData();
    setSaving(false);
  }

  async function addMember(group, selectedId = memberSelections[group.id]) {
    const participantId = selectedId;
    const person = candidatesFor(group).find(x => x.id === participantId);
    if (!person) return;
    setSaving(true);
    setError('');
    const result = await supabase.from('grupo_estudio_integrantes').insert({
      ciclo_id: group.ciclo_id, grupo_id: group.id, participante_id: person.id,
      nombre_integrante: person.nombre_completo, tipo_integrante: person.tipo
    });
    if (result.error) setError(result.error.code === '23505'
      ? 'Esta persona ya está asignada a un grupo de este año.'
      : 'No se pudo agregar a la persona. Verifica que su nivel y sexo coincidan con el grupo.');
    else {
      setMemberSelections(current => ({ ...current, [group.id]: '' }));
      await loadData();
    }
    setSaving(false);
  }

  async function moveServer(person, targetLevelId) {
    const targetLevel = levels.find(level => level.id === targetLevelId);
    if (!person?.inscripcionId || !targetLevel || !cycleId || !['servidor', 'entrenante'].includes(person.tipo)) return;
    if (person.nivelId === targetLevel.id) {
      setMovingServer(null);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const assignedResult = await supabase.from('grupo_estudio_integrantes')
      .select('id').eq('ciclo_id', cycleId).eq('participante_id', person.id).limit(1);
    if (assignedResult.error) {
      setError('No se pudo comprobar si el servidor ya está en un grupo. Actualiza e inténtalo de nuevo.');
      setSaving(false);
      return;
    }
    if (assignedResult.data?.length) {
      setError('Este servidor ya está agregado a un grupo. Primero debes quitarlo de ese grupo para cambiar su nivel.');
      setMovingServer(null);
      setSaving(false);
      await loadData();
      return;
    }
    const result = await supabase.from('inscripciones').update({ nivel_id: targetLevel.id })
      .eq('id', person.inscripcionId).eq('ciclo_id', cycleId).select('id').maybeSingle();
    if (result.error || !result.data) {
      setError('No se pudo cambiar el nivel del servidor. Verifica los permisos y vuelve a intentarlo.');
    } else {
      setMovingServer(null);
      setNotice(`${person.nombre_completo} ahora está asignado al Nivel ${targetLevel.numero} · ${targetLevel.nombre}.`);
      await loadData();
    }
    setSaving(false);
  }

  async function removeMember(member) {
    if (!window.confirm('¿Quitar a esta persona del grupo?')) return;
    setSaving(true);
    const result = await supabase.from('grupo_estudio_integrantes').delete().eq('id',member.id);
    if (result.error) setError('No se pudo quitar a la persona del grupo.');
    else await loadData();
    setSaving(false);
  }

  function exportGroups() {
    const workbook = XLSX.utils.book_new();
    const groupRows = orderedGroups.map(group => {
      const members = group.grupo_estudio_integrantes || [];
      return {
        'Año': selectedCycle?.anio || '',
        Nivel: group.nivel_numero,
        'Nombre del nivel': formatLevelName(group.nivel_nombre),
        Sexo: group.sexo === 'F' ? 'Hermanas' : 'Hermanos',
        Grupo: group.nombre,
        'Total integrantes': members.length,
        Jóvenes: members.filter(member => member.tipo_integrante === 'joven').length,
        Servidores: members.filter(member => ['servidor', 'entrenante'].includes(member.tipo_integrante)).length,
        Histórico: group.historico ? 'Sí' : 'No',
      };
    });
    const memberRows = orderedGroups.flatMap(group => {
      const members = [...(group.grupo_estudio_integrantes || [])].sort((a,b) =>
        (['servidor','entrenante'].includes(a.tipo_integrante) ? 0 : 1) -
        (['servidor','entrenante'].includes(b.tipo_integrante) ? 0 : 1) ||
        (a.nombre_integrante || '').localeCompare(b.nombre_integrante || '', 'es')
      );
      return members.map(member => {
        const person = participants.find(item => item.id === member.participante_id);
        return {
          'Año': selectedCycle?.anio || '',
          Nivel: group.nivel_numero,
          'Nombre del nivel': formatLevelName(group.nivel_nombre),
          Sexo: group.sexo === 'F' ? 'Hermana' : 'Hermano',
          Grupo: group.nombre,
          Integrante: member.nombre_integrante,
          'Asiste como': member.tipo_integrante === 'entrenante' ? 'Entrenante · Servidor' : formatParticipantType(member.tipo_integrante),
          Iglesia: person?.iglesia || 'Iglesia no registrada',
          'Fecha de nacimiento': person?.fecha_nacimiento || '',
          'Grado escolar': person?.anio_escolar || '',
        };
      });
    });
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(groupRows), 'Grupos');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(memberRows), 'Integrantes');
    XLSX.writeFile(workbook, `Grupos_Escuela_de_la_Verdad_${selectedCycle?.anio || 'año'}.xlsx`);
  }

  function printGroups(autoPrint = false) {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setError('El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.');
      return;
    }
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
    const sexSections = ['F', 'M'].map(sex => {
      const sexGroups = orderedGroups.filter(group => group.sexo === sex);
      if (!sexGroups.length) return '';
      const groupCards = sexGroups.map(group => {
        const members = [...(group.grupo_estudio_integrantes || [])].sort((a,b) =>
          (['servidor','entrenante'].includes(a.tipo_integrante)?0:1)-(['servidor','entrenante'].includes(b.tipo_integrante)?0:1) || (a.nombre_integrante || '').localeCompare(b.nombre_integrante || '', 'es')
        );
        const rows = members.length ? members.map((member,index) => {
          const person = participants.find(item => item.id === member.participante_id);
          const birthDate = person?.fecha_nacimiento ? new Date(person.fecha_nacimiento + 'T00:00:00').toLocaleDateString('es-HN') : '—';
          const type = member.tipo_integrante === 'entrenante' ? 'Entrenante · Servidor' : formatParticipantType(member.tipo_integrante);
          const bookNeed = member.tipo_integrante === 'joven' ? 'Sí' : 'No';
          return `<tr><td>${escapeHtml(member.nombre_integrante)}</td><td>${escapeHtml(type)}</td><td>${escapeHtml(person?.iglesia || 'Iglesia no registrada')}</td><td>${escapeHtml(birthDate)}</td><td>${escapeHtml(person?.anio_escolar || '—')}</td><td>${bookNeed}</td></tr>`;
        }).join('') : '<tr><td colspan="7" class="empty">Sin integrantes asignados</td></tr>';
        return `<article class="group"><h3>Nivel ${escapeHtml(group.nivel_numero)} · ${escapeHtml(formatLevelName(group.nivel_nombre))} — ${escapeHtml(group.nombre)}</h3><table><colgroup><col class="col-name"><col class="col-type"><col class="col-church"><col class="col-birth"><col class="col-school"><col class="col-book"></colgroup><thead><tr><th>Nombre</th><th>Asiste como</th><th>Iglesia</th><th>Fecha de nacimiento</th><th>Grado escolar</th><th>¿Necesita libro?</th></tr></thead><tbody>${rows}</tbody></table></article>`;
      }).join('');
      return `<section class="sex-section"><h2>${sex === 'F' ? 'HERMANAS' : 'HERMANOS'}</h2>${groupCards}</section>`;
    }).join('');
    printWindow.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Grupos de estudio · ${escapeHtml(selectedCycle?.anio || '')}</title><style>
      @page{size:auto;margin:15mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#17232a;margin:0;font-size:11px}
      h1{font-size:20px;margin:0 0 4px} .subtitle{color:#52616a;margin:0 0 22px}
      h2{font-size:16px;border-bottom:2px solid #263b43;padding-bottom:7px;margin:24px 0 14px}
      h3{font-size:12px;margin:0 0 7px;background:#f0f3f4;padding:8px}
      .preview-actions{display:flex;justify-content:flex-end;gap:10px;margin:0 0 18px}.preview-actions button{border:0;border-radius:6px;padding:10px 16px;background:#29483d;color:#fff;font-weight:600;cursor:pointer}.preview-actions .secondary{background:#e9eeeb;color:#29483d}
      body{padding:0 8px}
      .group{width:100%;min-width:0;margin:0;break-inside:avoid;border:1px solid #d5dcdf;padding:6px;overflow:visible}
      table{width:100%;min-width:0;table-layout:fixed;border-collapse:collapse}
      .col-number{width:4%}.col-name{width:19%}.col-type{width:12%}.col-church{width:15%}.col-birth{width:16%}.col-school{width:17%}.col-book{width:17%}
      th,td{border:1px solid #cbd3d7;padding:4px 3px;text-align:left;white-space:nowrap;overflow-wrap:normal;word-break:keep-all;hyphens:none;vertical-align:top;font-size:9px;line-height:1.2;letter-spacing:-.15px}th{background:#f7f8f8;line-height:1.15}
      .empty{text-align:center;color:#65737a;padding:10px}.sex-section{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;break-inside:auto}.sex-section h2{grid-column:1}
      @media(max-width:700px){body{padding:0 2px;font-size:10px}h1{font-size:17px}.subtitle{margin-bottom:12px}.group{padding:1px}h3{font-size:10px;padding:5px}th,td{font-size:7px;padding:3px 1px;line-height:1.15;letter-spacing:-.2px}.sex-section{grid-template-columns:1fr;gap:8px}}
      @page{size:landscape;margin:10mm}@media print{.preview-actions{display:none}.sex-section{grid-template-columns:minmax(0,1fr);break-before:page}.sex-section:first-of-type{break-before:auto}.group{overflow:visible;width:100%}table{display:table;width:100%;min-width:0;table-layout:auto}colgroup{display:table-column-group}thead{display:table-header-group}tbody{display:table-row-group}tbody tr{display:table-row;border:0;padding:0;margin:0}th,td{white-space:nowrap;overflow-wrap:normal;word-break:keep-all;hyphens:none}tbody td{display:table-cell;border:1px solid #cbd3d7;padding:4px;font-size:9px;line-height:1.2}tbody td::before{content:none!important}tbody td:nth-child(1){display:table-cell}tbody td:nth-child(2){font-size:9px;font-weight:normal}}
    </style></head><body><div class="preview-actions"><button class="secondary" onclick="if(window.opener&&!window.opener.closed){window.opener.focus();window.close();if(!window.closed&&document.referrer)window.location.replace(document.referrer);}else if(document.referrer){window.location.replace(document.referrer);}else{window.close();}">Volver</button><button onclick="window.print()">Guardar como PDF</button></div><h1>Escuela de la Verdad</h1><p class="subtitle">Grupos de estudio · Año ${escapeHtml(selectedCycle?.anio || '')}</p>${sexSections || '<p>No hay grupos registrados para este año.</p>'}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    if (autoPrint) printWindow.setTimeout(() => printWindow.print(), 500);
  }

  return (
    <section className="work-section">
      <button className="back-button" type="button" onClick={onBack}>← Volver a módulos</button>
      <div className="section-heading">
        <div><p className="eyebrow">ORGANIZACIÓN POR NIVEL Y SEXO</p><h2>Grupos de estudio</h2><p className="work-intro">Coordinación General organiza los grupos y asigna a cada integrante según su nivel y sexo.</p></div>
        <span className="module-count">{cycleGroups.length} grupos</span>
      </div>
      {loading ? <p className="empty-state">Cargando grupos…</p> : <>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="group-guidance" role="status">{notice}</p>}
        <div className="finance-toolbar">
          <label htmlFor="study-group-cycle">Año</label>
          <select id="study-group-cycle" value={cycleId} onChange={e=>{setCycleId(e.target.value);onGlobalCycleChange?.(e.target.value);}}>
            {cycles.map(x=><option key={x.id} value={x.id}>{x.anio} · {x.estado}</option>)}
          </select>
          <div className="group-main-search">
            <div className="group-picker-search"><span aria-hidden="true">⌕</span><input aria-label="Buscar en los grupos" placeholder="Nombre, grupo o nivel…" value={groupSearch} onChange={e=>setGroupSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')setAppliedGroupSearch(groupSearch);}} /></div>
            <button className="primary-button" type="button" onClick={()=>setAppliedGroupSearch(groupSearch)}>Buscar</button>
            {appliedGroupSearch && <button className="text-button" type="button" onClick={()=>{setGroupSearch('');setAppliedGroupSearch('');}}>Limpiar</button>}
          </div>
          <button className="text-button" type="button" onClick={loadData} disabled={saving}>Actualizar</button>
          <button className="primary-button" type="button" onClick={() => printGroups(false)} disabled={!cycleGroups.length}>Vista previa</button>
          <button className="primary-button" type="button" onClick={() => printGroups(true)} disabled={!cycleGroups.length}>Exportar PDF</button>
        </div>

        {selectedCycle?.anio === 2026 && <p className="group-guidance">Se prepararon grupos femeninos y masculinos para los seis niveles. La distribución de referencia es de 4 jóvenes y 2 servidores por grupo; no es un límite obligatorio. Los entrenantes cuentan como servidores.</p>}
        {(() => { const annualBookMembers = Array.from(new Map(cycleGroups.flatMap(g => (g.grupo_estudio_integrantes || []).filter(m => m.participante_id)).map(m => [m.participante_id, m])).values()); const needsBookCount = annualBookMembers.filter(m => m.tipo_integrante === 'joven').length; const noBookCount = annualBookMembers.filter(m => m.tipo_integrante !== 'joven').length; return <div className="group-guidance"><strong>Control de libros del año:</strong> {needsBookCount} necesitan libro · {noBookCount} no necesitan libro.</div>; })()}
        <div className="study-group-level-list">
          {filteredGroupsByLevel.map(levelGroup => <section className="study-level-row" key={levelGroup.id}>
            <h3 className="study-level-row-title">Nivel {levelGroup.numero} · {levelGroup.nombre}</h3>
            <div className="study-group-grid">
          {levelGroup.groups.map(group=>{
            const members = group.grupo_estudio_integrantes || [];
            const membersNeedingBooks = members.filter(member => member.tipo_integrante === 'joven').length;
            const membersNotNeedingBooks = members.filter(member => member.tipo_integrante !== 'joven').length;
            const candidates = group.historico ? [] : candidatesFor(group);
            const youngCandidates = candidates.filter(person => person.tipo === 'joven');
            const serverCandidates = candidates.filter(person => ['servidor','entrenante'].includes(person.tipo));
            const activePicker = memberPicker[group.id] || 'joven';
            const visibleCandidates = (activePicker === 'joven' ? youngCandidates : serverCandidates)
              .filter(person => person.nombre_completo.toLocaleLowerCase().includes((memberSearch[group.id] || '').toLocaleLowerCase()))
              .sort((a, b) => {
                if (activePicker !== 'joven') return (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es');
                const ageA = calculateAge(a.fecha_nacimiento);
                const ageB = calculateAge(b.fecha_nacimiento);
                if (ageA == null && ageB == null) return (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es');
                if (ageA == null) return 1;
                if (ageB == null) return -1;
                return ageA - ageB || (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es');
              });
            return <article className={`study-group-card ${group.sexo === 'F' ? 'sex-female' : 'sex-male'}`} key={group.id}>
              <div className="study-group-heading">
                <div><span className="group-level-label">Nivel {group.nivel_numero} · {formatLevelName(group.nivel_nombre)}</span><h3>{group.nombre}</h3></div>
                <span className="group-sex-label">{group.sexo === 'F' ? 'Hermanas' : 'Hermanos'}</span>
                {canEdit && !group.historico && selectedCycle?.estado !== 'cerrado' && <button className="text-button" type="button" onClick={()=>deleteGroup(group)} disabled={saving} title={members.length ? 'Primero quita a todos los integrantes' : 'Eliminar grupo'}>Eliminar grupo</button>}
              </div>
              <div className="group-member-count">{members.length} integrantes · {members.filter(m=>m.tipo_integrante==='joven').length} jóvenes · {members.filter(m=>['servidor','entrenante'].includes(m.tipo_integrante)).length} servidores</div>
              <div className="group-member-count">Libros: {membersNeedingBooks} necesitan · {membersNotNeedingBooks} no necesitan</div>
              <div className="group-member-list">
                {members.map((member,index)=>{
                  const person = participants.find(item=>item.id===member.participante_id);
                  const age = person ? calculateAge(person.fecha_nacimiento) : null;
                  return <div className="group-member-row" key={member.id}>
                    <span><strong>{member.nombre_integrante}</strong><small>{member.tipo_integrante === 'entrenante' ? 'Entrenante · Servidor' : formatParticipantType(member.tipo_integrante)}</small><small>{age == null ? 'Edad no registrada' : `${age} años`} · {person?.iglesia || 'Iglesia no registrada'}</small></span>
                    {canEdit && !group.historico && <button className="text-button" type="button" onClick={()=>removeMember(member)} disabled={saving}>Quitar</button>}
                  </div>;
                })}
                {!members.length && <p className="group-empty">Aún no hay integrantes asignados.</p>}
              </div>
              {canEdit && !group.historico && <div className="group-add-member-panel">
                <p className="group-picker-title">Agregar participantes</p>
                <div className="group-picker-tabs" role="tablist" aria-label="Tipo de participante">
                  <button type="button" role="tab" aria-selected={activePicker === 'joven'} className={activePicker === 'joven' ? 'group-picker-tab active young' : 'group-picker-tab'} onClick={()=>{setMemberPicker(current=>({...current,[group.id]:'joven'}));setMemberSearch(current=>({...current,[group.id]:''}));}}>Jóvenes <span>{youngCandidates.length}</span></button>
                  <button type="button" role="tab" aria-selected={activePicker === 'servidor'} className={activePicker === 'servidor' ? 'group-picker-tab active server' : 'group-picker-tab'} onClick={()=>{setMemberPicker(current=>({...current,[group.id]:'servidor'}));setMemberSearch(current=>({...current,[group.id]:''}));}}>Servidores <span>{serverCandidates.length}</span></button>
                </div>
                <div className="group-picker-search"><span aria-hidden="true">⌕</span><input aria-label={activePicker === 'joven' ? 'Buscar joven' : 'Buscar servidor'} placeholder={activePicker === 'joven' ? 'Buscar joven…' : 'Buscar servidor…'} value={memberSearch[group.id] || ''} onChange={e=>setMemberSearch(current=>({...current,[group.id]:e.target.value}))}/></div>
                <div className="group-picker-list">
                  {visibleCandidates.map(person=><div className="group-picker-person" key={person.id}><span className="group-picker-person-info"><span className="group-picker-name-line"><strong>{person.nombre_completo}</strong>{activePicker === 'servidor' && <span className={person.nivelId == null ? 'group-assignment-tag wildcard' : 'group-assignment-tag'}>{person.nivelId == null ? 'Comodín' : `N${levels.find(level=>level.id===person.nivelId)?.numero || ''}`}</span>}</span><small>{person.tipo === 'entrenante' ? 'Entrenante · Servidor' : person.tipo === 'joven' ? 'Joven' : 'Servidor'} · {calculateAge(person.fecha_nacimiento) == null ? 'Edad no registrada' : `${calculateAge(person.fecha_nacimiento)} años`} · {person.iglesia || 'Sin iglesia asignada'}</small>{activePicker === 'servidor' && movingServer?.personId === person.id && <span className="group-move-controls"><select aria-label={person.nivelId == null ? `Asignar nivel a ${person.nombre_completo}` : `Nuevo nivel para ${person.nombre_completo}`} value={movingServer.targetLevelId} onChange={event=>setMovingServer(current=>({...current,targetLevelId:event.target.value}))}><option value="">Seleccionar nivel</option>{levels.map(level=><option key={level.id} value={level.id} disabled={level.id===person.nivelId}>Nivel {level.numero} · {formatLevelName(level.nombre)}</option>)}</select><button className="group-picker-add" type="button" onClick={()=>moveServer(person,movingServer.targetLevelId)} disabled={saving || !movingServer.targetLevelId || movingServer.targetLevelId===person.nivelId}>Confirmar</button><button className="text-button" type="button" onClick={()=>setMovingServer(null)} disabled={saving}>Cancelar</button></span>}</span><span className="group-picker-actions"><button className="group-picker-add" type="button" onClick={()=>addMember(group,person.id)} disabled={saving}>＋ Agregar</button>{activePicker === 'servidor' && canEdit && selectedCycle?.estado !== 'cerrado' && <button className="text-button" type="button" onClick={()=>setMovingServer(current=>current?.personId===person.id ? null : ({personId:person.id,targetLevelId:person.nivelId ? '' : group.nivel_id}))} disabled={saving}>{movingServer?.personId===person.id ? 'Cerrar' : person.nivelId == null ? 'Asignar nivel…' : 'Mover a…'}</button>}</span></div>)}
                  {!visibleCandidates.length && <p className="group-picker-empty">{(activePicker === 'joven' ? youngCandidates : serverCandidates).length ? 'No hay coincidencias con esa búsqueda.' : activePicker === 'joven' ? 'No hay jóvenes disponibles de este nivel y sexo.' : 'No hay servidores disponibles de este nivel y sexo.'}</p>}
                </div>
              </div>}
              {group.historico && <span className="group-history-note">Registro histórico · solo consulta</span>}
            </article>;
          })}
            </div>
          </section>)}
          {!orderedGroups.length && <div className="empty-state">No hay grupos registrados para este año.</div>}
          {!!orderedGroups.length && !!appliedGroupSearch && !filteredGroupsByLevel.length && <div className="empty-state">No se encontraron grupos ni integrantes con “{appliedGroupSearch}”.</div>}
        </div>
        {canEdit && selectedCycle?.estado !== 'cerrado' && <div className="group-create-panel">
          <div><strong>Agregar otro grupo</strong><span>Úsalo cuando un nivel necesite más de un grupo del mismo sexo.</span></div>
          <div className="group-create-controls">
            <select aria-label="Nivel del nuevo grupo" value={newLevelId} onChange={e=>setNewLevelId(e.target.value)}>
              {levels.map(x=><option key={x.id} value={x.id}>Nivel {x.numero}</option>)}
            </select>
            <select aria-label="Sexo del nuevo grupo" value={newSex} onChange={e=>setNewSex(e.target.value)}>
              <option value="F">Hermana</option><option value="M">Hermano</option>
            </select>
            <button className="primary-button" type="button" onClick={addGroup} disabled={saving || !cycleId || !newLevelId}>Agregar grupo</button>
          </div>
        </div>}
      </>}
    </section>
  );
}


function Cabanas({ onBack, globalCycleId, onGlobalCycleChange, canEdit = true }) {
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [cabanas, setCabanas] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [children, setChildren] = useState([]);
  const [familyAssignments, setFamilyAssignments] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [churches, setChurches] = useState([]);
  const [familyLocality, setFamilyLocality] = useState('');
  const [serverEnrollments, setServerEnrollments] = useState([]);
  const [cycleId, setCycleId] = useState('');
  const [name, setName] = useState('');
  const [sex, setSex] = useState('F');
  const [capacity, setCapacity] = useState('6');
  const [location, setLocation] = useState('');
  const [selectedCabana, setSelectedCabana] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('');
  const [selectedFamilyCabana, setSelectedFamilyCabana] = useState('');
  const [selectedFamilyRoom, setSelectedFamilyRoom] = useState('');
  const [selectedFamilyMembers, setSelectedFamilyMembers] = useState([]);
  const [familyCandidate, setFamilyCandidate] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    const [cycleResult, cabinResult, groupResult, assignmentResult, childrenResult, familyResult, peopleResult, enrollmentResult, churchResult] = await Promise.all([
      supabase.from('ciclos_escolares').select('id,anio,estado').order('anio',{ascending:false}),
      supabase.from('cabanas').select('*').order('sexo').order('nombre'),
      supabase.from('grupos_estudio').select('id,ciclo_id,nivel_numero,nivel_nombre,sexo,nombre,numero,historico,grupo_estudio_integrantes(id,participante_id,nombre_integrante,tipo_integrante)').order('nivel_numero').order('sexo').order('numero'),
      supabase.from('cabana_grupos').select('id,ciclo_id,cabana_id,grupo_id'),
      supabase.from('ninos_acompanantes').select('id,ciclo_id,nombre_completo,edad,sexo,cabana_id,habitacion,activo').eq('activo',true),
      supabase.from('cabana_servidores').select('*'),
      supabase.from('participantes').select('id,nombre_completo,sexo,iglesia_id,tipo_participante').eq('activo',true),
      supabase.from('inscripciones').select('participante_id,ciclo_id,tipo_inscripcion,estado').neq('estado','retirado'),
      supabase.from('iglesias').select('id,nombre,activa').order('nombre')
    ]);
    const failed = [cycleResult,cabinResult,groupResult,assignmentResult,childrenResult,familyResult,peopleResult,enrollmentResult,churchResult].find(x=>x.error);
    if (failed) setError('No se pudo cargar el módulo de cabañas. Verifica los permisos y vuelve a actualizar.');
    else {
      setCycles(cycleResult.data||[]);
      setCabanas(cabinResult.data||[]);
      setGroups(groupResult.data||[]);
      setAssignments(assignmentResult.data||[]);
      setChildren(childrenResult.data||[]);
      setFamilyAssignments(familyResult.data||[]);
      setParticipants(peopleResult.data||[]);
      setChurches(churchResult.data||[]);
      setServerEnrollments(enrollmentResult.data||[]);
      const current = (cycleResult.data||[]).find(x=>x.anio===2026) || (cycleResult.data||[])[0];
      setCycleId(old=>globalCycleId||old||current?.id||'');
    }
    setLoading(false);
  }
  useEffect(()=>{loadData();},[]);
  useEffect(()=>{if(globalCycleId&&globalCycleId!==cycleId)setCycleId(globalCycleId);},[globalCycleId]);
  const selectedCycle = cycles.find(x=>x.id===cycleId);
  const cycleCabanas = cabanas.filter(x=>x.ciclo_id===cycleId);
  const cycleGroups = groups.filter(x=>x.ciclo_id===cycleId && !x.historico);
  const cycleAssignments = assignments.filter(x=>x.ciclo_id===cycleId);
  const cycleFamilyAssignments = familyAssignments.filter(x=>x.ciclo_id===cycleId);
  const enrolledParticipantIds = new Set(serverEnrollments.filter(item=>item.ciclo_id===cycleId && item.estado!=='retirado' && item.participante_id).map(item=>item.participante_id));
  const cycleFamilyParticipants = participants.filter(person=>enrolledParticipantIds.has(person.id));
  const cycleFamilyOptions = cycleFamilyParticipants.map(person=>{
    const church=churches.find(item=>item.id===person.iglesia_id);
    return {...person,localidad:church?.nombre||'Sin localidad',tipo_integrante:person.tipo_participante||'participante'};
  }).filter(person=>!cycleFamilyAssignments.some(a=>a.participante_id===person.id));
  const familyLocalities = [...new Set(cycleFamilyParticipants.map(person=>churches.find(item=>item.id===person.iglesia_id)?.nombre||'Sin localidad'))].sort((a,b)=>a.localeCompare(b,'es'));
  const filteredFamilyOptions = cycleFamilyOptions.filter(person=>!familyLocality||person.localidad===familyLocality);
  const familyRoomCapacity = room => room===3?10:6;
  const familyRoomOccupancy = (cabinId,room) => cycleFamilyAssignments.filter(item=>item.cabana_id===cabinId && Number(item.habitacion)===Number(room)).length;
  const familyRoomOptions = [1,2,3,4,5].map(room=>({room,capacity:familyRoomCapacity(room),used:familyRoomOccupancy(selectedFamilyCabana,room)}));
  const assignedGroups = new Set(cycleAssignments.map(x=>x.grupo_id));
  // Quienes ya están alojados en cabañas familiares conservan su grupo de estudio,
  // pero no vuelven a ocupar espacio en las cabañas generales.
  const familyParticipantIds = new Set(cycleFamilyAssignments.map(item=>item.participante_id).filter(Boolean));
  const normalizeCabanaName = value => Array.from((value||'').normalize('NFD')).filter(char=>char.charCodeAt(0)<768||char.charCodeAt(0)>879).join('').trim().toLocaleLowerCase('es');
  const familyParticipantNames = new Set(cycleFamilyAssignments.map(item=>normalizeCabanaName(item.nombre_integrante)).filter(Boolean));
  // Excluir del cupo general a quien ya tiene alojamiento familiar, incluso si un registro antiguo no conserva participante_id.
  const generalCabanaGroupMembers = group => (group.grupo_estudio_integrantes||[]).filter(member=>
    !familyParticipantIds.has(member.participante_id) && !familyParticipantNames.has(normalizeCabanaName(member.nombre_integrante))
  );
  const groupSize = group => generalCabanaGroupMembers(group).length;
  const assignedTo = cabana => cycleAssignments.filter(x=>x.cabana_id===cabana.id).map(x=>groups.find(g=>g.id===x.grupo_id)).filter(Boolean);
  const childrenInCabana = cabana => children.filter(child=>child.ciclo_id===cycleId && child.cabana_id===cabana.id && child.activo!==false);
  const serversInCabana = cabana => cycleFamilyAssignments.filter(server=>server.cabana_id===cabana.id);
  const familyAdultSex = person => participants.find(item=>item.id===person.participante_id)?.sexo || '';
  const sortFamilyRoomAdults = (people, room) => [...people].sort((a,b)=>room===3 ? a.nombre_integrante.localeCompare(b.nombre_integrante,'es') : (familyAdultSex(a)==='M'?0:familyAdultSex(a)==='F'?1:2)-(familyAdultSex(b)==='M'?0:familyAdultSex(b)==='F'?1:2) || a.nombre_integrante.localeCompare(b.nombre_integrante,'es'));
  const sortFamilyRoomChildren = (items, room) => [...items].sort((a,b)=>room===3 ? a.nombre_completo.localeCompare(b.nombre_completo,'es') : Number(b.edad)-Number(a.edad) || a.nombre_completo.localeCompare(b.nombre_completo,'es'));
  const occupancy = cabana => assignedTo(cabana).reduce((sum,g)=>sum+groupSize(g),0) + childrenInCabana(cabana).length + serversInCabana(cabana).length;
  const availableGroups = cycleGroups.filter(g=>!assignedGroups.has(g.id));

  async function addCabana(event) {
    event.preventDefault();
    if (!cycleId || !name.trim() || Number(capacity)<1 || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result=await supabase
        .from('cabanas')
        .insert({ciclo_id:cycleId,nombre:name.trim(),sexo,capacidad:Number(capacity),ubicacion:location.trim()||null})
        .abortSignal(AbortSignal.timeout(15000));
      if(result.error) {
        const timedOut=result.error.name==='AbortError' || result.error.hint?.includes('aborted');
        setError(result.error.code==='23505'
          ? 'Ya existe una cabaña con ese nombre para este sexo y año.'
          : timedOut
            ? 'La solicitud tardó demasiado y se interrumpió. Actualiza la lista antes de volver a intentar para evitar duplicados.'
            : 'No se pudo guardar la cabaña. '+(result.error.message||'Verifica la conexión e inténtalo de nuevo.'));
        return;
      }
      setName(''); setLocation(''); setNotice('Cabaña agregada.');
      void loadData();
    } catch (err) {
      setError('Ocurrió un problema al guardar la cabaña. Actualiza la lista antes de volver a intentar para evitar duplicados.');
    } finally {
      setSaving(false);
    }
  }
  async function assignGroup(event) {
    event.preventDefault();
    if(!selectedCabana||!selectedGroup)return;
    setSaving(true);setError('');setNotice('');
    const cabin=cycleCabanas.find(x=>x.id===selectedCabana);
    const group=cycleGroups.find(x=>x.id===selectedGroup);
    if(!cabin||!group||cabin.sexo!==group.sexo){setError('La cabaña y el grupo deben corresponder al mismo sexo.');setSaving(false);return;}
    const result=await supabase.from('cabana_grupos').insert({ciclo_id:cycleId,cabana_id:selectedCabana,grupo_id:selectedGroup});
    if(result.error) setError(result.error.message?.includes('capacidad')?'La capacidad no alcanza para alojar al grupo completo. Selecciona una cabaña con más lugares.':result.error.message?.includes('otro sexo')?'No se puede mezclar hermanos y hermanas en una misma cabaña.':'No se pudo asignar el grupo. Verifica si ya está alojado.');
    else {setSelectedGroup('');setNotice('Grupo asignado completo.');await loadData();}
    setSaving(false);
  }
  async function assignFamilyServer(event) {
    event.preventDefault();
    const cabin=cycleCabanas.find(x=>x.id===selectedFamilyCabana);
    const room=Number(selectedFamilyRoom);
    const people=participants.filter(person=>selectedFamilyMembers.includes(person.id));
    if(!cabin||cabin.sexo!=='FAM'||!room||!people.length)return;
    const capacity=familyRoomCapacity(room);
    const used=familyRoomOccupancy(cabin.id,room);
    if(used>0){setError('Esta habitación ya está asignada a otra familia. Selecciona una habitación disponible.');return;}
    if(people.length>capacity){setError(`La habitación ${room} admite ${capacity} personas. La familia seleccionada tiene ${people.length}.`);return;}
    if(occupancy(cabin)+people.length>cabin.capacidad){setError('La cantidad de integrantes supera la capacidad total de la cabaña.');return;}
    setSaving(true);setError('');setNotice('');
    const rows=people.map(person=>({ciclo_id:cycleId,cabana_id:cabin.id,participante_id:person.id,grupo_id:null,nombre_integrante:person.nombre_completo,tipo_integrante:person.tipo_participante||'participante',habitacion:room}));
    const inserted=await supabase.from('cabana_servidores').insert(rows);
    if(inserted.error){setError(inserted.error.code==='23505'?'Uno o más integrantes ya tienen una asignación de alojamiento. Actualiza la lista y verifica la familia.':`No se pudo asignar la familia: ${inserted.error.message||'error desconocido de la base de datos'}`);setSaving(false);return;}
    setSelectedFamilyMembers([]);setSelectedFamilyRoom('');setNotice(`Familia asignada a la habitación ${room}. Sus grupos de estudio permanecen intactos.`);await loadData();setSaving(false);
  }
  async function removeFamilyServer(item) {
    if(!window.confirm(`¿Retirar a ${item.nombre_integrante} de la habitación ${item.habitacion||'sin habitación registrada'}? Sus grupos de estudio no se modificarán.`))return;
    setSaving(true);setError('');setNotice('');
    const removed=await supabase.from('cabana_servidores').delete().eq('id',item.id);
    if(removed.error)setError('No se pudo retirar la asignación familiar.');
    else {setNotice('Integrante retirado de la asignación familiar. Sus grupos de estudio permanecen intactos.');await loadData();}
    setSaving(false);
  }

  async function removeAssignment(item) {
    if(!window.confirm('¿Retirar este grupo de la cabaña? El grupo de estudio no se modificará.'))return;
    setSaving(true);setError('');
    const result=await supabase.from('cabana_grupos').delete().eq('id',item.id);
    if(result.error)setError('No se pudo retirar la asignación.');
    else {setNotice('Asignación retirada. El grupo de estudio permanece intacto.');await loadData();}
    setSaving(false);
  }
  async function updateCabana(cabana, nextCapacity, nextLocation) {
    if(Number(nextCapacity)<occupancy(cabana)){setError('La capacidad no puede ser menor a la ocupación actual.');return;}
    setSaving(true);setError('');
    const result=await supabase.from('cabanas').update({capacidad:Number(nextCapacity),ubicacion:nextLocation.trim()||null}).eq('id',cabana.id);
    if(result.error)setError('No se pudo actualizar la cabaña.');
    else {setNotice('Datos de cabaña actualizados.');await loadData();}
    setSaving(false);
  }

  return <section className="work-section">
    <button className="back-button" type="button" onClick={onBack}>← Volver a módulos</button>
    <div className="section-heading"><div><p className="eyebrow">ALOJAMIENTO POR GRUPOS Y FAMILIAS</p><h2>Cabañas</h2><p className="work-intro">Registra los espacios disponibles, asigna grupos completos y aloja familias por habitación.</p></div><span className="module-count">{cycleCabanas.length} cabañas</span></div>
    {loading?<p className="empty-state">Cargando cabañas…</p>:<>
      {error&&<p className="auth-error" role="alert">{error}</p>}
      {notice&&<p className="field-hint" role="status">{notice}</p>}
      <div className="finance-toolbar"><label htmlFor="cabana-cycle">Año</label><select id="cabana-cycle" value={cycleId} onChange={e=>{setCycleId(e.target.value);onGlobalCycleChange?.(e.target.value);}}>{cycles.map(x=><option key={x.id} value={x.id}>{x.anio} · {x.estado}</option>)}</select><button className="text-button" type="button" onClick={loadData} disabled={saving}>Actualizar</button></div>
      <div className="cabin-summary"><article><span>Grupos de estudio</span><strong>{cycleGroups.length}</strong></article><article><span>Grupos alojados</span><strong>{cycleAssignments.length}</strong></article><article><span>Por asignar</span><strong>{availableGroups.length}</strong></article><article><span>Integrantes en familiares</span><strong>{cycleFamilyAssignments.length}</strong></article><article><span>Niños alojados</span><strong>{children.filter(child=>child.ciclo_id===cycleId && child.cabana_id && child.activo!==false).length}</strong></article></div>
      {canEdit && selectedCycle?.estado!=='cerrado'&&<div className="cabin-forms">
        <form className="profile-card cabin-form" onSubmit={addCabana}><p className="eyebrow">REGISTRAR ESPACIO</p><h3>Nueva cabaña</h3>
          <label htmlFor="cabana-name">Nombre o número *</label><input id="cabana-name" value={name} onChange={e=>setName(e.target.value)} placeholder="Ej. Cabaña 1" required/>
          <label htmlFor="cabana-sex">Para *</label><select id="cabana-sex" value={sex} onChange={e=>setSex(e.target.value)}><option value="F">Hermanas</option><option value="M">Hermanos</option><option value="FAM">Familias</option></select>
          <label htmlFor="cabana-capacity">Capacidad de personas *</label><input id="cabana-capacity" type="number" min="1" step="1" value={capacity} onChange={e=>setCapacity(e.target.value)} required/>
          <label htmlFor="cabana-location">Ubicación / sector (opcional)</label><input id="cabana-location" value={location} onChange={e=>setLocation(e.target.value)} placeholder="Edificio, zona o referencia"/>
          <button className="primary-button" type="submit" disabled={saving||!name.trim()||Number(capacity)<1}>{saving?'Guardando…':'Agregar cabaña'}</button>
        </form>
        <form className="profile-card cabin-form" onSubmit={assignGroup}><p className="eyebrow">ASIGNAR ALOJAMIENTO</p><h3>Asignar grupo completo</h3>
          <label htmlFor="cabana-select">Cabaña *</label><select id="cabana-select" value={selectedCabana} onChange={e=>{setSelectedCabana(e.target.value);setSelectedGroup('');}} required><option value="">Seleccionar cabaña</option>{cycleCabanas.filter(c=>c.sexo!=='FAM').map(c=><option key={c.id} value={c.id}>{c.nombre} · {c.sexo==='F'?'Hermanas':'Hermanos'} · {occupancy(c)}/{c.capacidad} lugares</option>)}</select>
          <label htmlFor="cabana-group-select">Grupo de estudio *</label><select id="cabana-group-select" value={selectedGroup} onChange={e=>setSelectedGroup(e.target.value)} required><option value="">Seleccionar grupo completo</option>{availableGroups.filter(g=>!selectedCabana||g.sexo===cycleCabanas.find(c=>c.id===selectedCabana)?.sexo).map(g=><option key={g.id} value={g.id}>{g.nombre} · N{g.nivel_numero} · {g.sexo==='F'?'Hermanas':'Hermanos'} · {groupSize(g)} integrantes</option>)}</select>
          <p className="field-hint">El sistema no divide los grupos. Si no hay capacidad suficiente, crea o selecciona otra cabaña para alojar al grupo completo.</p>
          <button className="primary-button" type="submit" disabled={saving||!selectedCabana||!selectedGroup}>Asignar grupo</button>
        </form>
        <form className="profile-card cabin-form cabin-family-form" onSubmit={assignFamilyServer}><p className="eyebrow">ASIGNACIÓN FAMILIAR</p><h3>Alojar una familia</h3>
          <label htmlFor="cabana-family-select">Cabaña familiar *</label><select id="cabana-family-select" value={selectedFamilyCabana} onChange={e=>{setSelectedFamilyCabana(e.target.value);setSelectedFamilyRoom('');setSelectedFamilyMembers([]);setFamilyCandidate('');}} required><option value="">Seleccionar cabaña familiar</option>{cycleCabanas.filter(c=>c.sexo==='FAM').map(c=><option key={c.id} value={c.id}>{c.nombre} · {occupancy(c)}/{c.capacidad} lugares</option>)}</select>
          <label htmlFor="cabana-family-room">Habitación *</label><select id="cabana-family-room" value={selectedFamilyRoom} onChange={e=>{setSelectedFamilyRoom(e.target.value);setFamilyCandidate('');}} required disabled={!selectedFamilyCabana}><option value="">Seleccionar habitación</option>{familyRoomOptions.filter(item=>item.used===0).map(item=><option key={item.room} value={item.room}>Habitación {item.room} · Capacidad {item.capacity} personas</option>)}</select>
          {selectedFamilyRoom&&<p className="field-hint">Habitación {selectedFamilyRoom}: capacidad para {familyRoomCapacity(Number(selectedFamilyRoom))} personas. Disponibles: {familyRoomCapacity(Number(selectedFamilyRoom))}.</p>}
          <label htmlFor="cabana-family-locality">Filtrar por localidad</label><select id="cabana-family-locality" value={familyLocality} onChange={e=>{setFamilyLocality(e.target.value);setFamilyCandidate('');}}><option value="">Todas las localidades</option>{familyLocalities.map(locality=><option key={locality} value={locality}>{locality}</option>)}</select>
          <label htmlFor="cabana-family-members">Seleccionar integrante *</label><div className="family-member-selector"><select id="cabana-family-members" value={familyCandidate} onChange={e=>setFamilyCandidate(e.target.value)} disabled={!selectedFamilyCabana||!selectedFamilyRoom||!filteredFamilyOptions.length}><option value="">Elegir participante de la lista</option>{filteredFamilyOptions.filter(person=>!selectedFamilyMembers.includes(person.id)).map(person=><option key={person.id} value={person.id}>{person.nombre_completo} · {person.localidad}</option>)}</select><button className="secondary-button" type="button" disabled={!familyCandidate||selectedFamilyMembers.length>=familyRoomCapacity(Number(selectedFamilyRoom))} onClick={()=>{if(familyCandidate&&!selectedFamilyMembers.includes(familyCandidate)){setSelectedFamilyMembers(current=>[...current,familyCandidate]);setFamilyCandidate('');}}}>Agregar</button></div>
          <div className="family-selected-members"><strong>{selectedFamilyMembers.length} integrantes seleccionados</strong>{selectedFamilyMembers.length===0?<p className="field-hint">Elige cada integrante y pulsa «Agregar».</p>:selectedFamilyMembers.map(id=>{const person=participants.find(item=>item.id===id);return person?<div className="cabin-group-row" key={id}><span><strong>{person.nombre_completo}</strong><small>{churches.find(item=>item.id===person.iglesia_id)?.nombre||'Sin localidad'}</small></span><button className="text-button" type="button" onClick={()=>setSelectedFamilyMembers(current=>current.filter(item=>item!==id))}>Quitar</button></div>:null;})}</div>
          <p className="field-hint">Selecciona a todos los integrantes de una misma familia. Habitaciones 1, 2, 4 y 5: 6 personas; habitación 3: 10 personas. Los grupos de estudio no se modifican.</p>
          <button className="primary-button" type="submit" disabled={saving||!selectedFamilyCabana||!selectedFamilyRoom||!selectedFamilyMembers.length}>Asignar familia</button>
        </form>
      </div>}
      <div className="cabin-grid">{cycleCabanas.map(cabana=>{
        const members=assignedTo(cabana); const cabinChildren=childrenInCabana(cabana); const familyServers=serversInCabana(cabana); const used=occupancy(cabana);
        return <article className="cabin-card" key={cabana.id}><div className="cabin-card-heading"><div><span>{cabana.sexo==='F'?'Hermanas':cabana.sexo==='M'?'Hermanos':'Familias'}{cabana.ubicacion?' · '+cabana.ubicacion:''}</span><h3>{cabana.nombre}</h3></div><strong>{used}/{cabana.capacidad}</strong></div>
          <div className="cabin-capacity-track"><span style={{width:Math.min(100,cabana.capacidad?used/cabana.capacidad*100:0)+'%'}}/></div>
          <div className="cabin-group-list">{cabana.sexo==='FAM' ? <div className="family-room-summary">{[1,2,3,4,5].map(room=>{const adults=sortFamilyRoomAdults(familyServers.filter(person=>Number(person.habitacion)===room),room);const kids=sortFamilyRoomChildren(cabinChildren.filter(child=>Number(child.habitacion)===room),room);const peopleCount=adults.length+kids.length;const roomCapacity=familyRoomCapacity(room);return <section className="family-room-card" key={room}><div className="family-room-heading"><strong>Habitación {room}</strong><span>Ocupación: {peopleCount} de {roomCapacity} personas</span></div><div className="cabin-capacity-track"><span style={{width:Math.min(100,peopleCount/roomCapacity*100)+'%'}}/></div>{peopleCount ? <div className="family-room-people">{adults.map(person=><div className="cabin-group-row" key={person.id}><span><strong>{person.nombre_integrante}</strong><small>{person.tipo_integrante==='entrenante'?'Entrenante':person.tipo_integrante==='servidor'?'Servidor':'Integrante familiar'}</small></span>{canEdit&&<button className="text-button" type="button" onClick={()=>removeFamilyServer(person)} disabled={saving}>Retirar</button>}</div>)}{kids.map(child=><div className="cabin-group-row" key={child.id}><span><strong>{child.nombre_completo}</strong><small>Niños · {child.edad} años</small></span></div>)}</div> : <p className="group-empty">Disponible</p>}</section>;})}</div> : <>{members.map(g=>{const link=cycleAssignments.find(x=>x.grupo_id===g.id);return <div className="cabin-group-row" key={g.id}><span><strong>{g.nombre}</strong><small>Nivel {g.nivel_numero} · {groupSize(g)} integrantes</small></span>{canEdit && <button className="text-button" type="button" onClick={()=>removeAssignment(link)} disabled={saving}>Retirar</button>}</div>;})}{!members.length&&<p className="group-empty">Todavía no hay grupos asignados.</p>}</>}</div>
          {canEdit && <div className="cabin-edit-row"><label>Capacidad <input aria-label={'Capacidad de '+cabana.nombre} type="number" min={Math.max(1,used)} defaultValue={cabana.capacidad} key={cabana.id+'-'+cabana.capacidad}/></label><label>Ubicación <input aria-label={'Ubicación de '+cabana.nombre} defaultValue={cabana.ubicacion||''} key={cabana.id+'-loc-'+(cabana.ubicacion||'')} /></label><button className="text-button" type="button" disabled={saving} onClick={e=>{const box=e.currentTarget.parentElement;updateCabana(cabana,box.querySelector('input[type=number]').value,box.querySelector('input[type=text]').value);}}>Guardar cambios</button></div>}
        </article>;
      })}
      {!cycleCabanas.length&&<div className="empty-state">Todavía no hay cabañas configuradas para este año. Agrega los espacios del lugar actual.</div>}
      </div>
    </>}
  </section>;
}


function NinosAcompanantes({ onBack, globalCycleId, onGlobalCycleChange, canEdit = true, canReadEnrollmentTotals = true }) {
  const [cycles, setCycles] = useState([]);
  const [churches, setChurches] = useState([]);
  const [cabanas, setCabanas] = useState([]);
  const [children, setChildren] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [cycleId, setCycleId] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('F');
  const [churchId, setChurchId] = useState('');
  const [responsible, setResponsible] = useState('');
  const [cabanaId, setCabanaId] = useState('');
  const [childRoom, setChildRoom] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadData() {
    setLoading(true); setError('');
    const [cycleResult, churchResult, cabinResult, childResult, enrollmentResult] = await Promise.all([
      supabase.from('ciclos_escolares').select('id,anio,estado').order('anio',{ascending:false}),
      supabase.from('iglesias').select('id,nombre').order('nombre'),
      supabase.from('cabanas').select('id,ciclo_id,nombre,sexo,capacidad').order('nombre'),
      supabase.from('ninos_acompanantes').select('*').order('nombre_completo'),
      canReadEnrollmentTotals
        ? supabase.from('inscripciones').select('ciclo_id,participante_id,estado,tipo_participacion')
        : Promise.resolve({ data: [], error: null })
    ]);
    const failed = [cycleResult,churchResult,cabinResult,childResult,enrollmentResult].find(result=>result.error);
    if (failed) setError('No se pudo cargar el registro de niños acompañantes. Verifica los permisos y vuelve a actualizar.');
    else {
      setCycles(cycleResult.data||[]); setChurches(churchResult.data||[]); setCabanas(cabinResult.data||[]);
      setChildren(childResult.data||[]); setEnrollments(enrollmentResult.data||[]);
      const current = (cycleResult.data||[]).find(item=>item.anio===2026) || (cycleResult.data||[])[0];
      setCycleId(old=>globalCycleId||old||current?.id||'');
    }
    setLoading(false);
  }
  useEffect(()=>{loadData();},[]);
  useEffect(()=>{if(globalCycleId&&globalCycleId!==cycleId)setCycleId(globalCycleId);},[globalCycleId]);

  const selectedCycle = cycles.find(item=>item.id===cycleId);
  const cycleChildren = children.filter(child=>child.ciclo_id===cycleId);
  const activeChildren = cycleChildren.filter(child=>child.activo!==false);
  const enrolledPeople = new Set(enrollments.filter(item=>item.ciclo_id===cycleId&&item.estado!=='retirado'&&item.tipo_participacion!=='no_asistio').map(item=>item.participante_id));
  const totalForMeals = enrolledPeople.size + activeChildren.length;
  const cycleCabins = cabanas.filter(cabin=>cabin.ciclo_id===cycleId);

  async function addChild(event) {
    event?.preventDefault?.();
    if (!cycleId) { setError('No hay un año seleccionado. Pulsa Actualizar y vuelve a intentarlo.'); return; }
    if (!name.trim() || age==='' || Number(age)<0 || Number(age)>17 || !responsible.trim() || (cabanaId && !childRoom)) { setError('Completa el nombre, la edad y la persona responsable. Si asignas una cabaña familiar, selecciona también la habitación.'); return; }
    setSaving(true); setError(''); setNotice('');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const result = await supabase.from('ninos_acompanantes').insert({
        ciclo_id:cycleId,nombre_completo:name.trim(),edad:Number(age),sexo:sex,
        iglesia_id:churchId||null,responsable_nombre:responsible.trim(),cabana_id:cabanaId||null,habitacion:cabanaId?Number(childRoom):null
      }).abortSignal(controller.signal);
      if (result.error) {
        const message = result.error.message || '';
        setError(message.includes('capacity')||message.includes('capacidad')?'La cabaña seleccionada ya no tiene espacio suficiente.':message.includes('mismo sexo')?'Selecciona una cabaña del mismo sexo.':`No se pudo registrar al niño: ${message}`);
      } else {
        setName('');setAge('');setSex('F');setChurchId('');setResponsible('');setCabanaId('');setChildRoom('');
        setNotice('Niño registrado correctamente.');
        setSaving(false);
        await loadData();
      }
    } catch (err) {
      setError(controller.signal.aborted?'La solicitud tardó más de 20 segundos y se canceló. Revisa tu conexión e inténtalo de nuevo.':(err?.message || 'No se pudo completar el registro. Revisa tu conexión e inténtalo de nuevo.'));
    } finally {
      clearTimeout(timeoutId);
      setSaving(false);
    }
  }

  async function updateChildCabin(child,nextCabanaId,nextRoom) {
    if(nextCabanaId&&!nextRoom){setError('Selecciona también la habitación familiar.');return;}
    setSaving(true);setError('');setNotice('');
    const result=await supabase.from('ninos_acompanantes').update({cabana_id:nextCabanaId||null,habitacion:nextCabanaId?Number(nextRoom):null}).eq('id',child.id);
    if(result.error) setError(result.error.message?.includes('habitación')||result.error.message?.includes('habitacion')?'La habitación seleccionada no tiene capacidad suficiente o no está disponible.':result.error.message?.includes('capacidad')?'La cabaña no tiene espacio suficiente para este niño.':`No se pudo actualizar la asignación: ${result.error.message}`);
    else {setNotice(nextCabanaId?`Niño asignado a ${cabinName(nextCabanaId)}, habitación ${nextRoom}.`:'Asignación de cabaña retirada.');await loadData();}
    setSaving(false);
  }

  async function toggleChild(child) {
    const nextActive=child.activo===false;
    if(!nextActive&&!window.confirm('¿Retirar a este niño del ciclo? Dejará de contarse para cabañas y alimentación.'))return;
    setSaving(true);setError('');setNotice('');
    const result=await supabase.from('ninos_acompanantes').update({activo:nextActive}).eq('id',child.id);
    if(result.error)setError('No se pudo actualizar el registro del niño.');
    else {setNotice(nextActive?'Niño reactivado.':'Niño retirado del ciclo.');await loadData();}
    setSaving(false);
  }

  const churchName=id=>churches.find(church=>church.id===id)?.nombre||'Sin iglesia';
  const cabinName=id=>cycleCabins.find(cabin=>cabin.id===id)?.nombre||'Sin cabaña asignada';
  const childRoomCapacity=room=>Number(room)===3?10:6;
  const normalizedSearch=search.trim().toLocaleLowerCase('es');
  const visibleChildren=cycleChildren.filter(child=>!normalizedSearch||[child.nombre_completo,child.responsable_nombre,churchName(child.iglesia_id)].some(value=>String(value||'').toLocaleLowerCase('es').includes(normalizedSearch)))
    .sort((a,b)=>Number(b.activo)-Number(a.activo)||a.nombre_completo.localeCompare(b.nombre_completo,'es'));

  return <section className="work-section">
    <button className="back-button" type="button" onClick={onBack}>← Volver a módulos</button>
    <div className="section-heading"><div><p className="eyebrow">REGISTRO FAMILIAR INDEPENDIENTE</p><h2>Niños</h2><p className="work-intro">Registra aquí a los niños de los servidores y sus familias. Este registro no se mezcla con Participantes, Inscripciones ni grupos de estudio.</p></div><span className="module-count">{activeChildren.length} niños activos</span></div>
    {loading?<p className="empty-state">Cargando niños acompañantes…</p>:<>
      {error&&<p className="auth-error" role="alert">{error}</p>}{notice&&<p className="field-hint" role="status">{notice}</p>}
      <div className="finance-toolbar"><label htmlFor="children-cycle">Año</label><select id="children-cycle" value={cycleId} onChange={event=>{setCycleId(event.target.value);onGlobalCycleChange?.(event.target.value);}}>{cycles.map(item=><option key={item.id} value={item.id}>{item.anio} · {item.estado}</option>)}</select><button className="text-button" type="button" onClick={loadData} disabled={saving}>Actualizar</button></div>
      <div className="cabin-summary">
        <article><span>Niños registrados</span><strong>{activeChildren.length}</strong></article>
        <article><span>Con cabaña asignada</span><strong>{activeChildren.filter(child=>child.cabana_id).length}</strong></article>
        <article><span>Pendientes de cabaña</span><strong>{activeChildren.filter(child=>!child.cabana_id).length}</strong></article>
        {canReadEnrollmentTotals && <article><span>Total estimado para alimentación</span><strong>{totalForMeals}</strong><small>{enrolledPeople.size} inscritos + {activeChildren.length} niños</small></article>}
      </div>
      {canEdit&&selectedCycle?.estado!=='cerrado'&&<div className="profile-card cabin-form">
        <p className="eyebrow">NUEVO REGISTRO</p><h3>Agregar niño</h3>
        <div className="participant-fields">
          <div className="participant-field"><label htmlFor="child-name">Nombre completo *</label><input id="child-name" value={name} onChange={event=>setName(event.target.value)} placeholder="Nombre y apellidos" maxLength={180} required/></div>
          <div className="participant-field"><label htmlFor="child-age">Edad *</label><input id="child-age" type="number" min="0" max="17" step="1" value={age} onChange={event=>setAge(event.target.value)} placeholder="Años" required/></div>
          <div className="participant-field"><label htmlFor="child-sex">Sexo *</label><select id="child-sex" value={sex} onChange={event=>{setSex(event.target.value);setCabanaId('');}}><option value="F">Niña</option><option value="M">Niño</option></select></div>
          <div className="participant-field"><label htmlFor="child-church">Iglesia</label><select id="child-church" value={churchId} onChange={event=>setChurchId(event.target.value)}><option value="">Sin iglesia asignada</option>{churches.map(church=><option key={church.id} value={church.id}>{church.nombre}</option>)}</select></div>
          <div className="participant-field"><label htmlFor="child-responsible">Padre, madre o servidor responsable *</label><input id="child-responsible" value={responsible} onChange={event=>setResponsible(event.target.value)} placeholder="Nombre de la persona responsable" maxLength={180} required/></div>
          <div className="participant-field"><label htmlFor="child-cabin">Cabaña familiar (opcional)</label><select id="child-cabin" value={cabanaId} onChange={event=>{setCabanaId(event.target.value);setChildRoom('');}}><option value="">Pendiente de asignar</option>{cycleCabins.filter(cabin=>cabin.sexo==='FAM').map(cabin=><option key={cabin.id} value={cabin.id}>{cabin.nombre}</option>)}</select></div>
          <div className="participant-field"><label htmlFor="child-room">Habitación</label><select id="child-room" value={childRoom} onChange={event=>setChildRoom(event.target.value)} disabled={!cabanaId}><option value="">Seleccionar habitación</option>{[1,2,3,4,5].map(room=><option key={room} value={room}>Habitación {room} · {childRoomCapacity(room)} personas</option>)}</select></div>
        </div>
        <button className="primary-button" type="button" onClick={addChild} disabled={saving||!cycleId||!name.trim()||age===''||Number(age)<0||Number(age)>17||!responsible.trim()||selectedCycle?.estado==='cerrado'}>{saving?'Guardando…':'Agregar niño'}</button>
      </div>}
      <div className="participant-list">
        <div className="finance-toolbar"><label htmlFor="child-search">Buscar</label><input id="child-search" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Nombre del niño o responsable"/><span className="field-hint">{visibleChildren.length} registros</span></div>
        {visibleChildren.length===0?<p className="empty-state">Todavía no hay niños acompañantes registrados para este año.</p>:visibleChildren.map(child=><article className="participant-row" key={child.id}>
          <div className="participant-info"><strong>{child.nombre_completo}</strong><span>{child.edad} años · {child.sexo==='F'?'Niña':'Niño'} · {churchName(child.iglesia_id)}</span><span>Responsable: {child.responsable_nombre}</span><span>{child.cabana_id?`${cabinName(child.cabana_id)} · Habitación ${child.habitacion||'sin asignar'}`:'Sin cabaña asignada'}</span><span className={child.activo===false?'status-inactive':'status-active'}>{child.activo===false?'Retirado':'Activo'}</span></div>
          <div className="participant-actions">
            <label className="child-cabin-assignment">Cabaña familiar<select aria-label={'Cabaña para '+child.nombre_completo} defaultValue={child.cabana_id||''} disabled={!canEdit||saving||child.activo===false||selectedCycle?.estado==='cerrado'}><option value="">Sin asignar</option>{cycleCabins.filter(cabin=>cabin.sexo==='FAM').map(cabin=><option key={cabin.id} value={cabin.id}>{cabin.nombre}</option>)}</select></label>
            <label className="child-cabin-assignment">Habitación<select aria-label={'Habitación para '+child.nombre_completo} defaultValue={child.habitacion||''} disabled={!canEdit||saving||child.activo===false||selectedCycle?.estado==='cerrado'}><option value="">Seleccionar</option>{[1,2,3,4,5].map(room=><option key={room} value={room}>Habitación {room} · {childRoomCapacity(room)} personas</option>)}</select></label>
            {canEdit&&<button className="text-button" type="button" onClick={event=>{const fields=event.currentTarget.parentElement.querySelectorAll('select');updateChildCabin(child,fields[0].value,fields[1].value);}} disabled={saving||child.activo===false||selectedCycle?.estado==='cerrado'}>Guardar alojamiento</button>}
            {canEdit&&<button className="text-button" type="button" onClick={()=>toggleChild(child)} disabled={saving||selectedCycle?.estado==='cerrado'}>{child.activo===false?'Restaurar':'Retirar'}</button>}
          </div>
        </article>)}
      </div>
    </>}
  </section>;
}

function VisitorDemo() {
  useEffect(() => {
    if (!supabase) return;
    try {
      const key = 'ev-visitor-logged';
      if (window.sessionStorage.getItem(key) === '1') return;
      window.sessionStorage.setItem(key, '1');
      supabase.from('visitor_access_events').insert({ section: 'inicio' }).then(() => {});
    } catch (_) {
      // El acceso público sigue funcionando aunque el navegador bloquee el almacenamiento.
    }
  }, []);

  return (
    <main className="visitor-shell">
      <header className="visitor-topbar">
        <div className="visitor-brand">
          <img src="/logo-escuela-verdad.png" alt="Escuela de la Verdad" />
          <div><strong>Escuela de la Verdad</strong><span>HONDURAS · DIOS · EDUCACIÓN · CARÁCTER</span></div>
        </div>
        <span className="visitor-tag">INFORMACIÓN GENERAL</span>
      </header>
      <div className="visitor-layout">
        <section className="visitor-content">
          <p className="eyebrow">ESCUELA DE LA VERDAD · HONDURAS</p>
          <h1>Bienvenidos</h1>
          <p className="visitor-lead">Un espacio de formación en la Palabra de Dios, crecimiento espiritual, convivencia y servicio.</p>
          <div className="visitor-stats">
            <article><span>Próxima edición</span><strong>2026</strong><small>26 al 31 de diciembre</small></article>
            <article><span>Propósito</span><strong>La Palabra</strong><small>Conocer y disfrutar a Cristo</small></article>
            <article><span>Enfoque</span><strong>Formación</strong><small>Vida, carácter y servicio</small></article>
          </div>
          <h2>Acerca de la Escuela</h2>
          <p className="visitor-lead">La Escuela de la Verdad es un tiempo dedicado a profundizar en las Escrituras, crecer en la vida cristiana y servir juntos al Señor.</p>
          <div className="visitor-module-grid">
            <article><span>01</span><strong>Formación bíblica</strong><small>Aprendizaje y estudio de la Palabra.</small></article>
            <article><span>02</span><strong>Vida cristiana</strong><small>Crecimiento espiritual y comunión.</small></article>
            <article><span>03</span><strong>Servicio</strong><small>Aprender a servir con amor y fidelidad.</small></article>
          </div>
          <p className="visitor-disclaimer">Esta página pública contiene únicamente información general. Los registros de participantes, inscripciones, grupos y finanzas son privados y requieren autorización.</p>
        </section>
      </div>
      <footer className="visitor-footer">Escuela de la Verdad · Honduras <span>Información pública</span></footer>
    </main>
  );
}


function getSharedTemporaryPassword() {
  const key = 'ev_shared_temporary_password';
  let value = window.sessionStorage.getItem(key);
  const isValid = candidate =>
    typeof candidate === 'string' &&
    candidate.length >= 10 &&
    /[A-Za-z]/.test(candidate) &&
    /[0-9]/.test(candidate);

  // Regenerate old session passwords that may lack a required digit or letter.
  if (!isValid(value)) {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const alphabet = letters + digits + '!@#$%';
    const bytes = new Uint8Array(18);
    window.crypto.getRandomValues(bytes);
    const chars = [
      letters[bytes[0] % letters.length],
      digits[bytes[1] % digits.length],
      ...Array.from(bytes.slice(2), byte => alphabet[byte % alphabet.length]),
    ];
    // Shuffle so the required letter and digit are not fixed at the start.
    for (let i = chars.length - 1; i > 0; i--) {
      const j = bytes[i] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    value = chars.join('');
    window.sessionStorage.setItem(key, value);
  }
  return value;
}

const USER_ROLES = [
  { value: 'coordinacion_general', label: 'Coordinación General' },
  { value: 'coordinador', label: 'Coordinador' },
  { value: 'instructor', label: 'Instructor' },
  { value: 'finanzas', label: 'Finanzas' },
  { value: 'consulta', label: 'Consulta' },
];

function AdministracionUsuarios({ onBack, currentUserId }) {
  const [users, setUsers] = useState([]);
  const [churches, setChurches] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword] = useState(() => getSharedTemporaryPassword());
  const [newRole, setNewRole] = useState('coordinador');
  const [newChurch, setNewChurch] = useState('');

  async function callAdmin(body) {
    const { data, error: invokeError } = await supabase.functions.invoke('administrar-usuarios', { body });
    if (invokeError) {
      let message = invokeError.message || 'No se pudo completar la operación.';
      try {
        const payload = await invokeError.context?.json();
        if (payload?.error) message = payload.error;
      } catch { /* Keep the original error message. */ }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function loadUsers() {
    setLoading(true);
    setError('');
    try {
      const [result, churchResult] = await Promise.all([
        callAdmin({ action: 'list' }),
        supabase.from('iglesias').select('id,nombre').order('nombre'),
      ]);
      if (churchResult.error) throw new Error('No se pudo cargar la lista de iglesias.');
      setUsers(result.users || []);
      setChurches(churchResult.data || []);
      setDrafts(Object.fromEntries((result.users || []).map(user => [user.id, user.rol])));
    } catch (err) {
      setError(err.message || 'No se pudieron cargar los usuarios.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadUsers(); }, []);

  async function createUser(event) {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      await callAdmin({
        action: 'create',
        nombre: name.trim(),
        email: newEmail.trim(),
        password: newPassword,
        rol: newRole,
        iglesia_id: newChurch || null,
      });
      setName(''); setNewEmail(''); setNewRole('coordinador'); setNewChurch('');
      setNotice('La cuenta se creó. Comparte la contraseña temporal de forma privada; el usuario deberá cambiarla al ingresar por primera vez.');
      await loadUsers();
    } catch (err) {
      setError(err.message || 'No se pudo crear la cuenta.');
    } finally {
      setSaving(false);
    }
  }

  async function saveUser(user) {
    setSaving(true); setError(''); setNotice('');
    try {
      await callAdmin({ action: 'update', user_id: user.id, rol: drafts[user.id] || user.rol, activo: user.activo });
      setNotice('Cambios guardados para ' + (user.nombre || user.email) + '.');
      await loadUsers();
    } catch (err) {
      setError(err.message || 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleUser(user) {
    const action = user.activo ? 'inhabilitar' : 'habilitar';
    if (!window.confirm('¿Deseas ' + action + ' la cuenta de ' + (user.nombre || user.email) + '?')) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await callAdmin({ action: 'update', user_id: user.id, rol: drafts[user.id] || user.rol, activo: !user.activo });
      setNotice('La cuenta se ' + (user.activo ? 'inhabilitó' : 'habilitó') + ' correctamente.');
      await loadUsers();
    } catch (err) {
      setError(err.message || 'No se pudo cambiar el estado de la cuenta.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="work-section">
      <button className="back-button" type="button" onClick={onBack}>← Volver a módulos</button>
      <div className="section-heading">
        <div><p className="eyebrow">ACCESOS Y PERMISOS</p><h2>Administración de usuarios</h2><p className="work-intro">Crea cuentas para el equipo de la Escuela de la Verdad y asigna el acceso correspondiente a cada persona.</p></div>
        <span className="module-count">{users.length} cuentas</span>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p className="field-hint" role="status">{notice}</p>}
      <form className="church-form user-create-form" onSubmit={createUser}>
        <p className="eyebrow">NUEVA CUENTA</p>
        <h3>Agregar usuario</h3>
        <div className="user-form-grid">
          <label>Nombre completo<input value={name} onChange={e=>setName(e.target.value)} maxLength={120} autoComplete="name" required /></label>
          <label>Correo electrónico<input type="email" value={newEmail} onChange={e=>setNewEmail(e.target.value)} autoComplete="off" required /></label>
          <label>Perfil<select value={newRole} onChange={e=>setNewRole(e.target.value)}>{USER_ROLES.map(role=><option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
          <label>Iglesia (opcional)<select value={newChurch} onChange={e=>setNewChurch(e.target.value)}><option value="">Sin iglesia asignada</option>{churches.map(church=><option key={church.id} value={church.id}>{church.nombre}</option>)}</select></label>
          <label className="user-password-field">Contraseña temporal compartida<input type="text" value={newPassword} readOnly autoComplete="off" /><small>Se genera automáticamente y se reutiliza para las cuentas creadas en esta sesión. Cada usuario deberá cambiarla al entrar por primera vez.</small><button className="text-button" type="button" onClick={()=>{navigator.clipboard?.writeText(newPassword);setNotice('Contraseña temporal copiada. Compártela de forma privada.');}}>Copiar contraseña</button></label>
        </div>
        <div className="participant-submit"><button className="primary-button" type="submit" disabled={saving || !name.trim() || !newEmail.trim() || newPassword.length < 10}>{saving ? 'Guardando…' : 'Crear cuenta'}</button></div>
      </form>
      <div className="user-list-heading"><div><p className="eyebrow">CUENTAS REGISTRADAS</p><h3>Usuarios del sistema</h3></div><button className="text-button" type="button" onClick={loadUsers} disabled={loading || saving}>Actualizar</button></div>
      {loading ? <p className="empty-state">Cargando usuarios…</p> : users.length === 0 ? <p className="empty-state">No hay cuentas registradas.</p> : (
        <div className="user-list">
          {users.map(user => (
            <article className="user-row" key={user.id}>
              <div className="user-info"><strong>{user.nombre || 'Nombre no registrado'}</strong><span>{user.email}</span><small>Creada: {user.created_at ? new Date(user.created_at).toLocaleDateString('es-HN') : '—'}{user.last_sign_in_at ? ' · Último acceso: ' + new Date(user.last_sign_in_at).toLocaleDateString('es-HN') : ' · Sin iniciar sesión'}</small><span className={user.activo ? 'status-active' : 'status-inactive'}>{user.activo ? 'Activa' : 'Inactiva'}</span></div>
              <div className="user-actions">
                <label>Perfil<select value={drafts[user.id] || user.rol} disabled={saving || user.id === currentUserId} onChange={e=>setDrafts(current=>({...current,[user.id]:e.target.value}))}>{USER_ROLES.map(role=><option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
                <button className="text-button" type="button" onClick={()=>saveUser(user)} disabled={saving || user.id === currentUserId || (drafts[user.id] || user.rol) === user.rol}>Guardar perfil</button>
                <button className="text-button" type="button" onClick={()=>toggleUser(user)} disabled={saving || user.id === currentUserId}>{user.activo ? 'Inhabilitar' : 'Habilitar'}</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="user-admin-note">Por seguridad, esta sección solo está disponible para Coordinación General. No se permite inhabilitar ni cambiar el perfil de la cuenta con la que tienes abierta esta sesión.</p>
    </section>
  );
}

export default function App() {
  const visitorMode = new URLSearchParams(window.location.search).get('modo') === 'visitante';
  const [session, setSession] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showFirstPassword, setShowFirstPassword] = useState(false);
  const [showConfirmFirstPassword, setShowConfirmFirstPassword] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [resetEmailSending, setResetEmailSending] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [firstPassword, setFirstPassword] = useState('');
  const [confirmFirstPassword, setConfirmFirstPassword] = useState('');
  const [savingFirstPassword, setSavingFirstPassword] = useState(false);
  const [firstPasswordError, setFirstPasswordError] = useState('');

  const [activeModule, setActiveModule] = useState('');
  const [globalCycles, setGlobalCycles] = useState([]);
  const [globalCycleId, setGlobalCycleId] = useState('');

  useEffect(() => {
    if (activeModule) window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeModule]);
  const [churches, setChurches] = useState([]);
  const [churchesLoading, setChurchesLoading] = useState(false);
  const [churchError, setChurchError] = useState('');
  const [churchName, setChurchName] = useState('');
  const [churchSearch, setChurchSearch] = useState('');
  const [churchEditId, setChurchEditId] = useState('');
  const [churchEditName, setChurchEditName] = useState('');
  const [responsibleDrafts, setResponsibleDrafts] = useState({});
  const [responsiblePhoneDrafts, setResponsiblePhoneDrafts] = useState({});
  const [savingChurch, setSavingChurch] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [selectedParticipant, setSelectedParticipant] = useState(null);
  const [selectedParticipantGroup, setSelectedParticipantGroup] = useState(null);
  const [editingParticipant, setEditingParticipant] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadSelectedParticipantGroup() {
      setSelectedParticipantGroup(null);
      if (!selectedParticipant?.id || !globalCycleId) return;
      const result = await supabase
        .from('grupo_estudio_integrantes')
        .select('grupo_id, grupos_estudio(numero,nombre)')
        .eq('participante_id', selectedParticipant.id)
        .eq('ciclo_id', globalCycleId)
        .maybeSingle();
      if (!cancelled && !result.error && result.data) setSelectedParticipantGroup(result.data.grupos_estudio || null);
    }
    loadSelectedParticipantGroup();
    return () => { cancelled = true; };
  }, [selectedParticipant?.id, globalCycleId]);
  const [participantBeforeEdit, setParticipantBeforeEdit] = useState(null);
  const [savingParticipantChanges, setSavingParticipantChanges] = useState(false);
  const [participantsLoading, setParticipantsLoading] = useState(false);
  const [participantSearch, setParticipantSearch] = useState('');
  const [participantLocalityFilter, setParticipantLocalityFilter] = useState('');
  const [participantLevelFilter, setParticipantLevelFilter] = useState('');
  const [participantSexFilter, setParticipantSexFilter] = useState('');
  const [participantTypeFilter, setParticipantTypeFilter] = useState('');
  const [participantError, setParticipantError] = useState('');
  const [showAddParticipant, setShowAddParticipant] = useState(false);
  const [participantName, setParticipantName] = useState('');
  const [participantChurch, setParticipantChurch] = useState('');
  const [participantType, setParticipantType] = useState('');
  const [participantEducationSystem, setParticipantEducationSystem] = useState('');
  const [participantSchoolYear, setParticipantSchoolYear] = useState('');
  const [participantSemester, setParticipantSemester] = useState('');
  const [participantBirthDate, setParticipantBirthDate] = useState('');
  const [participantSex, setParticipantSex] = useState('');
  const [participantPhone, setParticipantPhone] = useState('');
  const [participantNeedsBook, setParticipantNeedsBook] = useState('false');
  const [participantDiet, setParticipantDiet] = useState('');
  const [participantGuidelinesSigned, setParticipantGuidelinesSigned] = useState('false');
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [savingParticipant, setSavingParticipant] = useState(false);
  const [enrollmentParticipants, setEnrollmentParticipants] = useState([]);
  const [enrollmentCycles, setEnrollmentCycles] = useState([]);
  const [enrollmentLevels, setEnrollmentLevels] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState('');
  const [enrollmentCycleId, setEnrollmentCycleId] = useState('');
  const [enrollmentChurchId, setEnrollmentChurchId] = useState('');
  const [enrollmentSearch, setEnrollmentSearch] = useState('');
  const [showCancelledEnrollments, setShowCancelledEnrollments] = useState(false);
  const [cancellationTarget, setCancellationTarget] = useState(null);
  const [cancellationReason, setCancellationReason] = useState('');
  const [savingCancellation, setSavingCancellation] = useState(false);
  const [showEnrollmentForm, setShowEnrollmentForm] = useState(false);
  const [selectedEnrollmentIds, setSelectedEnrollmentIds] = useState([]);
  const [enrollmentServerLevels, setEnrollmentServerLevels] = useState({});
  const [enrollmentInitialLevels, setEnrollmentInitialLevels] = useState({});
  const [enrollmentSupportDays, setEnrollmentSupportDays] = useState({});
  const [enrollmentSupportParticipation, setEnrollmentSupportParticipation] = useState({});
  const [savingEnrollment, setSavingEnrollment] = useState(false);
  const [participationDrafts, setParticipationDrafts] = useState({});
  const [savingParticipationId, setSavingParticipationId] = useState('');
  const [closingCycleId, setClosingCycleId] = useState('');
  const [closureExceptions, setClosureExceptions] = useState({});
  const [savingCycleClosure, setSavingCycleClosure] = useState(false);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeError, setFinanceError] = useState('');
  const [financeCycles, setFinanceCycles] = useState([]);
  const [financeCycleId, setFinanceCycleId] = useState('');
  const [financeFees, setFinanceFees] = useState([]);
  const [financeFeeConfigs, setFinanceFeeConfigs] = useState([]);
  const [financeGeneralFeeAmount, setFinanceGeneralFeeAmount] = useState('4000');
  const [financeSavingFeeConfig, setFinanceSavingFeeConfig] = useState(false);
  const [showFinanceFeeConfig, setShowFinanceFeeConfig] = useState(false);
  const [financeAssigningFees, setFinanceAssigningFees] = useState(false);
  const [financePayments, setFinancePayments] = useState([]);
  const [financeMovements, setFinanceMovements] = useState([]);
  const [financeEnrollments, setFinanceEnrollments] = useState([]);
  const [financeLocalities, setFinanceLocalities] = useState([]);
  const [financeLocalityId, setFinanceLocalityId] = useState('');
  const [financeBalancesLocalityId, setFinanceBalancesLocalityId] = useState('');
  const [financeFeeReport, setFinanceFeeReport] = useState('');
  const [financeReportLocalityId, setFinanceReportLocalityId] = useState('');
  const [financeReportSex, setFinanceReportSex] = useState('');
  const [financeMovementType, setFinanceMovementType] = useState('cuota');
  const [financeConcept, setFinanceConcept] = useState('');
  const [financeAmount, setFinanceAmount] = useState('');
  const [financeDate, setFinanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [financeMethod, setFinanceMethod] = useState('efectivo');
  const [financeReference, setFinanceReference] = useState('');
  const [financeNotes, setFinanceNotes] = useState('');
  const [financeSaving, setFinanceSaving] = useState(false);
  const [financePaymentQuota, setFinancePaymentQuota] = useState('');
  const [financePaymentAmount, setFinancePaymentAmount] = useState('');
  const [financePaymentMora, setFinancePaymentMora] = useState('0');
  const [financePaymentDate, setFinancePaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [financePaymentMethod, setFinancePaymentMethod] = useState('efectivo');
  const [financePaymentReference, setFinancePaymentReference] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [selectedReport, setSelectedReport] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportCycles, setReportCycles] = useState([]);
  const [reportCycleId, setReportCycleId] = useState('');
  const [reportFilterChurch, setReportFilterChurch] = useState('todos');
  const [reportFilterLevel, setReportFilterLevel] = useState('todos');
  const [reportFilterType, setReportFilterType] = useState('todos');
  const [reportFilterStatus, setReportFilterStatus] = useState('todos');
  const [reportBreakdown, setReportBreakdown] = useState({ type: '', id: '' });
  const [reportParticipants, setReportParticipants] = useState([]);
  const [reportChurches, setReportChurches] = useState([]);
  const [reportLevels, setReportLevels] = useState([]);
  const [reportEnrollments, setReportEnrollments] = useState([]);
  const [reportFees, setReportFees] = useState([]);
  const [reportPayments, setReportPayments] = useState([]);
  const [reportMovements, setReportMovements] = useState([]);
  const [reportStudyGroups, setReportStudyGroups] = useState([]);
  const [reportCabanas, setReportCabanas] = useState([]);
  const [reportCabanaGroups, setReportCabanaGroups] = useState([]);
  const [reportCabanaPeople, setReportCabanaPeople] = useState([]);
  const [reportCabanaChildren, setReportCabanaChildren] = useState([]);


  useEffect(() => {
    if (visitorMode) { setCheckingSession(false); return undefined; }
    if (!isSupabaseConfigured) {
      setCheckingSession(false);
      return undefined;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!mounted) return;
      if (sessionError) setError('No pudimos comprobar tu sesión. Intenta actualizar la página.');
      setSession(data?.session ?? null);
      setCheckingSession(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      setSession(nextSession);
      setCheckingSession(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (visitorMode) return undefined;
    if (!session?.user?.id) {
      setProfile(null);
      setProfileError('');
      return;
    }

    let active = true;
    setProfileLoading(true);
    setProfileError('');
    supabase
      .from('perfiles')
      .select('nombre, rol, activo')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error: profileQueryError }) => {
        if (!active) return;
        if (profileQueryError) {
          setProfileError('La sesión está activa, pero no se pudo consultar tu perfil. Verifica que tengas un perfil activo en el sistema.');
          setProfile(null);
        } else if (!data?.activo) {
          setProfileError('Tu perfil está inactivo. Comunícate con Coordinación General.');
          setProfile(null);
        } else {
          setProfile(data);
        }
        setProfileLoading(false);
      });

    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (!session?.user?.id) return undefined;
    let active = true;
    supabase.from('ciclos_escolares').select('id, anio, estado').order('anio', { ascending: false }).then(({ data, error: cycleError }) => {
      if (!active || cycleError) return;
      const rows = data || [];
      setGlobalCycles(rows);
      const preferred = rows.find((cycle) => cycle.anio === 2026) || rows[0];
      setGlobalCycleId((current) => current || preferred?.id || '');
    });
    return () => { active = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!globalCycleId) return;
    setEnrollmentCycleId(globalCycleId);
    setSelectedEnrollmentIds([]);
    setEnrollmentServerLevels({});
    setEnrollmentInitialLevels({});
    setEnrollmentSupportDays({});
    setEnrollmentSupportParticipation({});
    setFinanceCycleId(globalCycleId);
    setReportCycleId(globalCycleId);
  }, [globalCycleId]);

  async function loadChurches() {
    setChurchesLoading(true);
    setChurchError('');
    const [churchResult, responsibleResult, enrollmentResult, participantResult] = await Promise.all([
      supabase.from('iglesias').select('id, nombre, created_at').order('nombre', { ascending: true }),
      supabase.from('responsables_iglesia').select('id, iglesia_id, nombre, telefono').order('nombre'),
      globalCycleId
        ? supabase.from('inscripciones').select('participante_id, estado').eq('ciclo_id', globalCycleId)
        : Promise.resolve({ data: [], error: null }),
      supabase.from('participantes').select('id, iglesia_id'),
    ]);

    if (churchResult.error || responsibleResult.error || enrollmentResult.error || participantResult.error) {
      setChurchError('No se pudieron consultar las iglesias y sus datos. Revisa la conexión y los permisos de acceso.');
      setChurches([]);
    } else {
      const counts = new Map();
      const churchByParticipant = new Map((participantResult.data || []).map(person => [person.id, person.iglesia_id]));
      (enrollmentResult.data || []).filter(enrollment => enrollment.estado !== 'retirado').forEach(enrollment => {
        const churchId = churchByParticipant.get(enrollment.participante_id);
        if (churchId) counts.set(churchId, (counts.get(churchId) || 0) + 1);
      });
      setChurches((churchResult.data || []).map(church => ({
        ...church,
        responsables: (responsibleResult.data || []).filter(person => person.iglesia_id === church.id),
        participantes: counts.get(church.id) || 0,
      })));
    }
    setChurchesLoading(false);
  }

  useEffect(() => {
    if (activeModule === 'Iglesias' && ['coordinacion_general', 'consulta'].includes(profile?.rol) && profile.activo) {
      loadChurches();
    }
  }, [activeModule, profile, globalCycleId]);

  async function loadParticipants() {
    setParticipantsLoading(true);
    setParticipantError('');
    const [
      { data: participantData, error: participantQueryError },
      { data: churchData, error: churchQueryError },
      { data: cycleEnrollmentData, error: cycleEnrollmentError },
      { data: levelData, error: levelQueryError },
    ] = await Promise.all([
      supabase.from('participantes')
        .select('id, codigo, nombre_completo, iglesia_id, tipo_participante, fecha_nacimiento, sexo, telefono, correo_registro, escolaridad_formulario, necesita_libro, dieta_especial, formulario_directrices_firmado, sistema_educativo, anio_escolar, semestre, activo, created_at')
        .order('nombre_completo', { ascending: true }),
      supabase.from('iglesias')
        .select('id, nombre, activa')
        .order('nombre', { ascending: true }),
      globalCycleId
        ? supabase.from('inscripciones').select('participante_id, nivel_id, estado').eq('ciclo_id', globalCycleId)
        : Promise.resolve({ data: [], error: null }),
      supabase.from('niveles').select('id, numero, nombre').order('numero', { ascending: true }),
    ]);

    if (participantQueryError || churchQueryError || cycleEnrollmentError || levelQueryError) {
      setParticipantError('No se pudieron consultar los participantes o las iglesias. Revisa la conexión y los permisos de acceso.');
      setParticipants([]);
      if (!churchQueryError) setChurches(churchData ?? []);
    } else {
      const cycleEnrollmentsByParticipant = new Map((cycleEnrollmentData ?? []).filter((item) => item.estado !== 'retirado').map((item) => [item.participante_id, item]));
      const levelsById = new Map((levelData ?? []).map((level) => [level.id, level]));
      const cycleParticipantIds = new Set(cycleEnrollmentsByParticipant.keys());
      setParticipants((participantData ?? []).filter((participant) => cycleParticipantIds.has(participant.id)).map((participant) => {
        const enrollment = cycleEnrollmentsByParticipant.get(participant.id);
        const level = enrollment?.nivel_id ? levelsById.get(enrollment.nivel_id) : null;
        return {
          ...participant,
          iglesia: (churchData ?? []).find((church) => church.id === participant.iglesia_id)?.nombre ?? '',
          nivel_numero: level?.numero ?? null,
          nivel_nombre: level?.nombre ?? '',
        };
      }));
      setChurches((churchData ?? []).filter((church) => church.activa));
    }
    setParticipantsLoading(false);
  }

  useEffect(() => {
    if (activeModule === 'Participantes' && ['coordinacion_general', 'consulta'].includes(profile?.rol) && profile.activo) {
      loadParticipants();
    }
  }, [activeModule, profile, globalCycleId]);

  useEffect(() => {
    setSelectedParticipant(null);
    setEditingParticipant(false);
    setParticipantBeforeEdit(null);
  }, [globalCycleId]);

  async function loadEnrollments() {
    setEnrollmentsLoading(true);
    setEnrollmentError('');
    const [
      { data: participantData, error: participantQueryError },
      { data: churchData, error: churchQueryError },
      { data: cycleData, error: cycleQueryError },
      { data: levelData, error: levelQueryError },
      { data: enrollmentData, error: enrollmentQueryError },
      { data: enrollmentDayData, error: enrollmentDayQueryError },
    ] = await Promise.all([
      supabase.from('participantes')
        .select('id, codigo, nombre_completo, iglesia_id, tipo_participante, activo')
        .order('nombre_completo', { ascending: true }),
      supabase.from('iglesias').select('id, nombre, activa'),
      supabase.from('ciclos_escolares')
        .select('id, anio, fecha_inicio, fecha_fin, estado')
        .order('anio', { ascending: false }),
      supabase.from('niveles')
        .select('id, numero, nombre, activo')
        .order('numero', { ascending: true }),
      supabase.from('inscripciones')
        .select('id, participante_id, ciclo_id, nivel_id, estado, observaciones, tipo_inscripcion, tipo_participacion, created_at')
        .order('created_at', { ascending: false }),
      supabase.from('inscripcion_dias').select('inscripcion_id, fecha, jornada'),
    ]);

    if (participantQueryError || churchQueryError || cycleQueryError || levelQueryError || enrollmentQueryError || enrollmentDayQueryError) {
      setEnrollmentError('No se pudieron consultar los datos de inscripciones. Revisa la conexión y los permisos de acceso.');
      setEnrollmentParticipants([]);
      setEnrollmentCycles([]);
      setEnrollmentLevels([]);
      setEnrollments([]);
    } else {
      setChurches((churchData ?? []).filter((church) => church.activa));
      const churchesById = new Map((churchData ?? []).map((church) => [church.id, church.nombre]));
      const participantsWithChurch = (participantData ?? []).map((participant) => ({
        ...participant,
        iglesia: churchesById.get(participant.iglesia_id) || '',
      }));
      const cycles = cycleData ?? [];
      const levels = levelData ?? [];
      const daysByEnrollment = new Map();
      (enrollmentDayData ?? []).forEach((day) => {
        const existing = daysByEnrollment.get(day.inscripcion_id) || [];
        existing.push(day);
        daysByEnrollment.set(day.inscripcion_id, existing);
      });
      const rows = (enrollmentData ?? []).map((enrollment) => {
        const participant = participantsWithChurch.find((item) => item.id === enrollment.participante_id);
        const cycle = cycles.find((item) => item.id === enrollment.ciclo_id);
        const level = levels.find((item) => item.id === enrollment.nivel_id);
        return {
          ...enrollment,
          participante: participant?.nombre_completo || 'Participante no disponible',
          codigo: participant?.codigo || '',
          iglesia: participant?.iglesia || '',
          anio: cycle?.anio ?? null,
          nivel: level?.nombre || (['servidor', 'entrenante'].includes(enrollment.tipo_inscripcion) && !enrollment.nivel_id ? 'Comodín' : 'Nivel no disponible'),
          numeroNivel: level?.numero ?? null,
          diasAsistencia: (daysByEnrollment.get(enrollment.id) || []).sort((a, b) => a.fecha.localeCompare(b.fecha)),
        };
      });
      setEnrollmentParticipants(participantsWithChurch);
      setEnrollmentCycles(cycles);
      setEnrollmentLevels(levels);
      setEnrollments(rows);
      setEnrollmentCycleId((current) => current || cycles[0]?.id || '');
    }
    setEnrollmentsLoading(false);
  }

  useEffect(() => {
    if (activeModule === 'Inscripciones' && ['coordinacion_general', 'consulta'].includes(profile?.rol) && profile.activo) {
      loadEnrollments();
    }
  }, [activeModule, profile, globalCycleId]);

  async function cancelEnrollment(enrollment) {
    if (!enrollment || enrollment.estado === 'retirado' || savingCancellation) return;
    setSavingCancellation(true);
    setEnrollmentError('');
    const reason = cancellationReason.trim();
    const stamp = new Date().toLocaleDateString('es-HN');
    const note = `Anulación ${stamp}: ${reason || 'Ya no participará en este ciclo.'}`;
    const observations = [enrollment.observaciones, note].filter(Boolean).join('\n');
    const { error: updateError } = await supabase.from('inscripciones')
      .update({ estado: 'retirado', observaciones: observations })
      .eq('id', enrollment.id);
    if (updateError) {
      setEnrollmentError('No se pudo cancelar la inscripción. No se modificaron los grupos; inténtalo nuevamente.');
      setSavingCancellation(false);
      return;
    }

    // Retira únicamente a esta persona de los grupos del ciclo cancelado.
    const { data: memberRows, error: memberQueryError } = await supabase
      .from('grupo_estudio_integrantes')
      .select('id, grupo_id')
      .eq('participante_id', enrollment.participante_id)
      .eq('ciclo_id', enrollment.ciclo_id);
    if (memberQueryError) {
      setEnrollmentError('La inscripción fue marcada como anulada, pero no se pudieron limpiar sus asignaciones de grupos. Actualiza los grupos y vuelve a intentarlo.');
    } else if (memberRows?.length) {
      const groupIds = [...new Set(memberRows.map((row) => row.grupo_id))];
      const { error: deleteMembersError } = await supabase.from('grupo_estudio_integrantes')
        .delete().in('id', memberRows.map((row) => row.id));
      if (deleteMembersError) {
        setEnrollmentError('La inscripción fue marcada como anulada, pero no se pudieron retirar todas sus asignaciones de grupos. Comunícate con Coordinación.');
      } else {
        // Si algún grupo quedó vacío, libera su espacio en la cabaña.
        for (const groupId of groupIds) {
          const { count, error: remainingError } = await supabase.from('grupo_estudio_integrantes')
            .select('id', { count: 'exact', head: true }).eq('grupo_id', groupId);
          if (!remainingError && count === 0) {
            await supabase.from('cabana_grupos').delete().eq('grupo_id', groupId).eq('ciclo_id', enrollment.ciclo_id);
          }
        }
      }
    }
    setCancellationTarget(null);
    setCancellationReason('');
    await loadEnrollments();
    setSavingCancellation(false);
  }

  async function restoreEnrollment(enrollment) {
    if (!enrollment || enrollment.estado !== 'retirado' || savingCancellation) return;
    if (!window.confirm(`¿Restaurar la inscripción de ${enrollment.participante}? Volverá a aparecer en los reportes, pero tendrás que asignarla nuevamente a un grupo y una cabaña.`)) return;
    setSavingCancellation(true);
    setEnrollmentError('');
    const stamp = new Date().toLocaleDateString('es-HN');
    const note = `Restauración ${stamp}: inscripción reactivada por Coordinación.`;
    const observations = [enrollment.observaciones, note].filter(Boolean).join('\n');
    const { error } = await supabase.from('inscripciones')
      .update({ estado: 'inscrito', observaciones: observations })
      .eq('id', enrollment.id);
    if (error) setEnrollmentError('No se pudo restaurar la inscripción. Inténtalo nuevamente.');
    await loadEnrollments();
    setSavingCancellation(false);
  }

  function getPreviousEnrollment(participantId, cycleId) {
    const selectedCycle = enrollmentCycles.find((cycle) => cycle.id === cycleId);
    if (!selectedCycle) return null;
    return enrollments
      .filter((item) => item.participante_id === participantId && item.anio !== null && item.anio < selectedCycle.anio)
      .sort((a, b) => b.anio - a.anio)[0] || null;
  }

  function getEnrollmentType(participantId, cycleId) {
    const previousEnrollment = getPreviousEnrollment(participantId, cycleId);
    const participantType = enrollmentParticipants.find((participant) => participant.id === participantId)?.tipo_participante;
    if (['mensajero', 'cocina'].includes(participantType)) return participantType;
    if (!previousEnrollment) return participantType || '';
    if (participantType === 'servidor' || previousEnrollment.tipo_inscripcion === 'servidor') return 'servidor';
    if (participantType === 'entrenante') return 'entrenante';
    const previousLevel = enrollmentLevels.find((level) => level.id === previousEnrollment.nivel_id);
    const previousNumber = previousLevel?.numero ?? previousEnrollment.numeroNivel ?? 1;
    return previousNumber === 6 && previousEnrollment.tipo_participacion === 'tiempo_completo'
      ? 'servidor'
      : participantType || 'joven';
  }

  function getRecommendedLevel(participantId, cycleId) {
    const previousEnrollment = getPreviousEnrollment(participantId, cycleId);
    const firstLevel = enrollmentLevels.find((level) => level.numero === 1 && level.activo)
      || enrollmentLevels.find((level) => level.numero === 1);
    if (!previousEnrollment) return firstLevel;
    const previousLevel = enrollmentLevels.find((level) => level.id === previousEnrollment.nivel_id);
    const previousNumber = previousLevel?.numero ?? previousEnrollment.numeroNivel ?? 1;
    const recommendedNumber = previousEnrollment.tipo_participacion === 'tiempo_completo'
      ? Math.min(previousNumber + 1, 6)
      : previousNumber;
    return enrollmentLevels.find((level) => level.numero === recommendedNumber && level.activo)
      || enrollmentLevels.find((level) => level.numero === recommendedNumber)
      || null;
  }

  function getEnrollmentLevelFor(participantId, cycleId, serverLevelId) {
    if (['mensajero', 'cocina'].includes(getEnrollmentType(participantId, cycleId))) return null;
    const previousEnrollment = getPreviousEnrollment(participantId, cycleId);
    if (!previousEnrollment) {
      return enrollmentLevels.find((level) => level.id === enrollmentInitialLevels[participantId] && level.activo) || null;
    }
    if (getEnrollmentType(participantId, cycleId) === 'servidor') {
      return enrollmentLevels.find((level) => level.id === serverLevelId && level.activo) || null;
    }
    return getRecommendedLevel(participantId, cycleId);
  }

  const enrolledParticipantIds = new Set(
    enrollments.filter((item) => item.ciclo_id === enrollmentCycleId).map((item) => item.participante_id)
  );
  const churchParticipants = enrollmentParticipants.filter(
    (participant) => participant.activo && participant.iglesia_id === enrollmentChurchId
  );
  const eligibleChurchParticipants = churchParticipants.filter(
    (participant) => !enrolledParticipantIds.has(participant.id)
  );
  const selectedEligibleParticipants = eligibleChurchParticipants.filter(
    (participant) => selectedEnrollmentIds.includes(participant.id)
  );
  const allEligibleSelected = eligibleChurchParticipants.length > 0
    && eligibleChurchParticipants.every((participant) => selectedEnrollmentIds.includes(participant.id));
  const selectedCycle = enrollmentCycles.find((cycle) => cycle.id === enrollmentCycleId);
  const selectedCycleDates = getCycleDates(selectedCycle?.fecha_inicio, selectedCycle?.fecha_fin);
  const courseCycleEnrollments = enrollments.filter((item) => item.ciclo_id === enrollmentCycleId
    && ['joven', 'servidor', 'entrenante'].includes(item.tipo_inscripcion));

  async function handleBulkAddEnrollments(event) {
    event.preventDefault();
    if (!enrollmentCycleId || !enrollmentChurchId || selectedEligibleParticipants.length === 0) {
      setEnrollmentError('Selecciona el año, la iglesia y al menos una persona.');
      return;
    }
    const rows = selectedEligibleParticipants.map((participant) => {
      const tipoInscripcion = getEnrollmentType(participant.id, enrollmentCycleId);
      const isSupport = ['mensajero', 'cocina'].includes(tipoInscripcion);
      const level = getEnrollmentLevelFor(participant.id, enrollmentCycleId, enrollmentServerLevels[participant.id]);
      const schedule = enrollmentSupportDays[participant.id] || {};
      const supportParticipation = enrollmentSupportParticipation[participant.id] || '';
      const courseParticipation = supportParticipation || 'tiempo_completo';
      const hasSelectedDays = selectedCycleDates.some((date) => schedule[date]);
      if (isSupport && (!hasSelectedDays || !['tiempo_completo', 'medio_tiempo'].includes(supportParticipation))) return null;
      if (!isSupport && courseParticipation === 'medio_tiempo' && !hasSelectedDays) return null;
      return tipoInscripcion && (isSupport || level) ? {
        participante_id: participant.id,
        ciclo_id: enrollmentCycleId,
        nivel_id: level?.id || null,
        tipo_inscripcion: tipoInscripcion,
        tipo_participacion: isSupport ? supportParticipation : (courseParticipation === 'medio_tiempo' ? 'medio_tiempo' : null),
        estado: 'inscrito',
      } : null;
    });
    if (rows.some((row) => !row)) {
      setEnrollmentError('Confirma el nivel de cada Joven, Servidor o Entrenante. Para cada Mensajero o persona de Cocina, selecciona tiempo completo o parcial y al menos un día de asistencia.');
      return;
    }

    setSavingEnrollment(true);
    setEnrollmentError('');
    const { data: insertedRows, error: insertError } = await supabase
      .from('inscripciones').insert(rows).select('id, participante_id');
    if (insertError) {
      setEnrollmentError(insertError.code === '23505'
        ? 'Una o más personas ya tienen inscripción en este año. Actualiza la lista e inténtalo de nuevo.'
        : 'No se pudieron guardar las inscripciones. Verifica los permisos e inténtalo de nuevo.');
    } else {
      const dayRows = (insertedRows || []).flatMap((inserted) => {
        const type = rows.find((row) => row.participante_id === inserted.participante_id)?.tipo_inscripcion;
        return selectedCycleDates
          .filter((date) => enrollmentSupportDays[inserted.participante_id]?.[date])
          .map((date) => ({
            inscripcion_id: inserted.id,
            fecha: date,
            jornada: enrollmentSupportDays[inserted.participante_id][date],
          }));
      });
      if (dayRows.length) {
        const { error: daysError } = await supabase.from('inscripcion_dias').insert(dayRows);
        if (daysError) {
          await supabase.from('inscripciones').delete().in('id', insertedRows.map((row) => row.id));
          setEnrollmentError('No se guardaron los días de asistencia; las inscripciones nuevas se revirtieron. Verifica que esté creada la tabla de días y vuelve a intentarlo.');
          setSavingEnrollment(false);
          return;
        }
      }
      setSelectedEnrollmentIds([]);
      setEnrollmentServerLevels({});
      setEnrollmentInitialLevels({});
      setEnrollmentSupportDays({});
      setEnrollmentSupportParticipation({});
      setShowEnrollmentForm(false);
      await loadEnrollments();
    }
    setSavingEnrollment(false);
  }

  function startCycleClosure() {
    const currentCycleRows = enrollments.filter((item) => item.ciclo_id === enrollmentCycleId && ['joven', 'servidor', 'entrenante'].includes(item.tipo_inscripcion));
    const existingExceptions = {};
    currentCycleRows.forEach((item) => {
      if (item.tipo_participacion && item.tipo_participacion !== 'tiempo_completo') {
        existingExceptions[item.id] = item.tipo_participacion;
      }
    });
    setClosureExceptions(existingExceptions);
    setClosingCycleId(enrollmentCycleId);
    setEnrollmentError('');
  }

  async function handleSaveCycleClosure() {
    const cycleRows = enrollments.filter((item) => item.ciclo_id === closingCycleId && ['joven', 'servidor', 'entrenante'].includes(item.tipo_inscripcion));
    if (cycleRows.length === 0) {
      setEnrollmentError('Este año no tiene inscripciones para cerrar.');
      return;
    }
    setSavingCycleClosure(true);
    setEnrollmentError('');
    const { error: defaultError } = await supabase
      .from('inscripciones')
      .update({ tipo_participacion: 'tiempo_completo' })
      .in('id', cycleRows.map((item) => item.id));

    if (defaultError) {
      setEnrollmentError('No se pudo guardar el cierre del año. No se confirmó ningún cambio; inténtalo de nuevo.');
      setSavingCycleClosure(false);
      return;
    }

    const exceptionGroups = ['medio_tiempo', 'no_asistio'];
    for (const status of exceptionGroups) {
      const ids = Object.entries(closureExceptions)
        .filter(([, value]) => value === status)
        .map(([id]) => id);
      if (ids.length === 0) continue;
      const { error: exceptionError } = await supabase
        .from('inscripciones')
        .update({ tipo_participacion: status })
        .in('id', ids);
      if (exceptionError) {
        setEnrollmentError('El año quedó marcado inicialmente como tiempo completo, pero no se pudieron guardar todas las excepciones. Tus selecciones siguen aquí; vuelve a guardar para completar el cierre.');
        setSavingCycleClosure(false);
        return;
      }
    }

    const promotedParticipantIds = cycleRows
      .filter((item) => item.tipo_inscripcion === 'joven'
        && item.numeroNivel === 6
        && (closureExceptions[item.id] || 'tiempo_completo') === 'tiempo_completo')
      .map((item) => item.participante_id);
    if (promotedParticipantIds.length > 0) {
      const { error: promotionError } = await supabase
        .from('participantes')
        .update({ tipo_participante: 'servidor' })
        .in('id', promotedParticipantIds);
      if (promotionError) {
        setEnrollmentError('Las participaciones se guardaron, pero no se pudo actualizar la opción «Asiste como» de quienes completaron el nivel 6. Puedes corregirla desde Participantes, en «Asiste como».');
        setSavingCycleClosure(false);
        await loadEnrollments();
        return;
      }
    }

    setClosingCycleId('');
    setClosureExceptions({});
    setParticipationDrafts({});
    await loadEnrollments();
    setSavingCycleClosure(false);
  }

  const hasDuplicateParticipant = participantName.trim() && participants.some(
    (participant) => participant.nombre_completo.trim().toLocaleLowerCase() === participantName.trim().toLocaleLowerCase()
  );

  async function handleAddParticipant(event) {
    event.preventDefault();
    const name = participantName.trim();
    if (!name || !participantSex || !participantType || (hasDuplicateParticipant && !confirmDuplicate)) return;
    setSavingParticipant(true);
    setParticipantError('');
    const hasEducationFields = !['mensajero', 'cocina'].includes(participantType);
    const hasBookAndGuidelines = ['joven', 'servidor', 'entrenante'].includes(participantType);
    const { error: insertError } = await supabase
      .from('participantes')
      .insert({
        nombre_completo: name,
        iglesia_id: participantChurch || null,
        tipo_participante: participantType,
        sistema_educativo: hasEducationFields && participantType !== 'entrenante' ? (participantEducationSystem || null) : null,
        anio_escolar: hasEducationFields ? (participantSchoolYear || null) : null,
        semestre: participantType === 'entrenante' ? (participantSemester || null) : null,
        fecha_nacimiento: participantBirthDate || null,
        sexo: participantSex,
        telefono: participantPhone.trim() || null,
        necesita_libro: hasBookAndGuidelines && participantNeedsBook === 'true',
        dieta_especial: participantDiet.trim() || null,
        formulario_directrices_firmado: hasBookAndGuidelines && participantGuidelinesSigned === 'true',
        activo: true,
      });

    if (insertError) {
      setParticipantError(insertError.code === '23505'
        ? 'No se pudo asignar un código único al participante. Inténtalo de nuevo.'
        : 'No se pudo guardar el participante. Verifica los permisos e inténtalo de nuevo.');
    } else {
      setParticipantName('');
      setParticipantChurch('');
      setParticipantType('');
      setParticipantEducationSystem('');
      setParticipantSchoolYear('');
      setParticipantSemester('');
      setParticipantBirthDate('');
      setParticipantSex('');
      setParticipantPhone('');
      setParticipantNeedsBook('false');
      setParticipantDiet('');
      setParticipantGuidelinesSigned('false');
      setConfirmDuplicate(false);
      setShowAddParticipant(false);
      await loadParticipants();
    }
    setSavingParticipant(false);
  }

  async function handleSaveParticipantChanges(event) {
    event.preventDefault();
    if (!selectedParticipant?.nombre_completo?.trim() || !selectedParticipant?.sexo || !selectedParticipant?.tipo_participante) return;
    setSavingParticipantChanges(true);
    setParticipantError('');
    const hasEducationFields = !['mensajero', 'cocina'].includes(selectedParticipant.tipo_participante);
    const hasBookAndGuidelines = ['joven', 'servidor', 'entrenante'].includes(selectedParticipant.tipo_participante);
    const changes = {
      nombre_completo: selectedParticipant.nombre_completo.trim(),
      iglesia_id: selectedParticipant.iglesia_id || null,
      tipo_participante: selectedParticipant.tipo_participante,
      sistema_educativo: hasEducationFields && selectedParticipant.tipo_participante !== 'entrenante' ? (selectedParticipant.sistema_educativo || null) : null,
      anio_escolar: hasEducationFields ? (selectedParticipant.anio_escolar || null) : null,
      semestre: selectedParticipant.tipo_participante === 'entrenante' ? (selectedParticipant.semestre || null) : null,
      fecha_nacimiento: selectedParticipant.fecha_nacimiento || null,
      sexo: selectedParticipant.sexo,
      telefono: selectedParticipant.telefono?.trim() || null,
      correo_registro: selectedParticipant.correo_registro?.trim() || null,
      necesita_libro: hasBookAndGuidelines && Boolean(selectedParticipant.necesita_libro),
      dieta_especial: selectedParticipant.dieta_especial?.trim() || null,
      formulario_directrices_firmado: hasBookAndGuidelines && Boolean(selectedParticipant.formulario_directrices_firmado),
    };
    const { error: updateError } = await supabase
      .from('participantes')
      .update(changes)
      .eq('id', selectedParticipant.id);

    if (updateError) {
      setParticipantError('No se pudieron guardar los cambios. Verifica los permisos e inténtalo de nuevo.');
    } else {
      const churchName = churches.find((church) => church.id === changes.iglesia_id)?.nombre
        ?? (changes.iglesia_id === selectedParticipant.iglesia_id ? selectedParticipant.iglesia : '');
      setSelectedParticipant({ ...selectedParticipant, ...changes, iglesia: churchName });
      setParticipantBeforeEdit(null);
      setEditingParticipant(false);
      await loadParticipants();
    }
    setSavingParticipantChanges(false);
  }

  async function handleToggleParticipant(participant) {
    setParticipantError('');
    const { error: updateError } = await supabase
      .from('participantes')
      .update({ activo: !participant.activo })
      .eq('id', participant.id);

    if (updateError) {
      setParticipantError('No se pudo actualizar el estado del participante.');
    } else {
      await loadParticipants();
    }
  }

  async function handleAddChurch(event) {
    event.preventDefault();
    const name = churchName.trim();
    if (!name) return;
    setSavingChurch(true);
    setChurchError('');
    const { error: insertError } = await supabase
      .from('iglesias')
      .insert({ nombre: name, activa: true });

    if (insertError) {
      setChurchError(insertError.code === '23505'
        ? 'Ya existe una iglesia con ese nombre.'
        : 'No se pudo guardar la iglesia. Verifica los permisos e inténtalo de nuevo.');
    } else {
      setChurchName('');
      await loadChurches();
    }
    setSavingChurch(false);
  }

  async function handleAddResponsible(church) {
    const name = (responsibleDrafts[church.id] || '').trim();
    const phone = (responsiblePhoneDrafts[church.id] || '').trim();
    if (!name) return;
    setSavingChurch(true);
    setChurchError('');
    const { error: insertError } = await supabase.from('responsables_iglesia').insert({
      iglesia_id: church.id, nombre: name, telefono: phone || null,
    });
    if (insertError) setChurchError('No se pudo guardar el responsable. Verifica los datos e inténtalo de nuevo.');
    else {
      setResponsibleDrafts(current => ({ ...current, [church.id]: '' }));
      setResponsiblePhoneDrafts(current => ({ ...current, [church.id]: '' }));
      await loadChurches();
    }
    setSavingChurch(false);
  }

  async function handleRemoveResponsible(responsible) {
    if (!window.confirm('¿Quitar a este responsable de la iglesia?')) return;
    setSavingChurch(true);
    setChurchError('');
    const { error: deleteError } = await supabase.from('responsables_iglesia').delete().eq('id', responsible.id);
    if (deleteError) setChurchError('No se pudo quitar el responsable.');
    else await loadChurches();
    setSavingChurch(false);
  }

  async function handleRenameChurch(church) {
    const name = churchEditName.trim();
    if (!name) return;
    setSavingChurch(true);
    setChurchError('');
    const { error: updateError } = await supabase.from('iglesias').update({ nombre: name }).eq('id', church.id);
    if (updateError) setChurchError(updateError.code === '23505' ? 'Ya existe una iglesia con ese nombre.' : 'No se pudo actualizar el nombre de la iglesia.');
    else {
      setChurchEditId('');
      setChurchEditName('');
      await loadChurches();
    }
    setSavingChurch(false);
  }


  async function loadFinanceData() {
    setFinanceLoading(true);
    setFinanceError('');
    const [
      { data: cycleRows, error: cycleErr },
      { data: feeRows, error: feeErr },
      { data: feeConfigRows, error: feeConfigErr },
      { data: paymentRows, error: paymentErr },
      { data: movementRows, error: movementErr },
      { data: enrollmentRows, error: enrollmentErr },
      { data: participantRows, error: participantErr },
      { data: localityRows, error: localityErr },
    ] = await Promise.all([
      supabase.from('ciclos_escolares').select('id, anio, estado').order('anio', { ascending: false }),
      supabase.from('cuotas_inscripcion').select('id, inscripcion_id, monto_base, monto_final'),
      supabase.from('configuracion_cuotas').select('ciclo_id, monto_general'),
      supabase.from('pagos_cuotas').select('id, cuota_inscripcion_id, monto, mora, fecha_pago, metodo, referencia').order('fecha_pago', { ascending: false }),
      supabase.from('movimientos_financieros').select('id, ciclo_id, tipo, concepto, monto, fecha, metodo, referencia, observaciones').order('fecha', { ascending: false }),
      supabase.from('inscripciones').select('id, participante_id, ciclo_id, tipo_inscripcion, nivel_id, estado'),
      supabase.from('participantes').select('id, nombre_completo, iglesia_id, sexo'),
      supabase.from('iglesias').select('id, nombre, activa').order('nombre', { ascending: true }),
    ]);

    // Los años y localidades deben mostrarse aunque falle otra consulta financiera.
    if (cycleErr) {
      setFinanceCycles([]);
      setFinanceError('No se pudieron cargar los años. Verifica los permisos de acceso a años escolares.');
      setFinanceLoading(false);
      return;
    }

    const cycles = cycleRows || [];
    setFinanceCycles(cycles);
    setFinanceCycleId((current) => current || globalCycleId || cycles.find((item) => item.anio === 2026)?.id || cycles[0]?.id || '');
    if (!localityErr) setFinanceLocalities((localityRows || []).filter((item) => item.activa !== false));

    if (feeErr || feeConfigErr || paymentErr || movementErr || enrollmentErr || participantErr || localityErr) {
      setFinanceError('Los años están cargados, pero faltan datos financieros. Verifica los permisos de las tablas de cuotas, pagos, movimientos, inscripciones, participantes e iglesias.');
      setFinanceLoading(false);
      return;
    }

    const localityMap = new Map((localityRows || []).map((item) => [item.id, item.nombre]));
    const participantMap = new Map((participantRows || []).map((p) => [p.id, { nombre: p.nombre_completo, iglesia_id: p.iglesia_id, sexo: p.sexo || '', localidad: localityMap.get(p.iglesia_id) || 'Sin localidad' }]));
    const enrollmentMap = new Map((enrollmentRows || []).map((item) => [item.id, {
      ...item, participante: participantMap.get(item.participante_id)?.nombre || 'Participante',
      iglesia_id: participantMap.get(item.participante_id)?.iglesia_id || '',
      localidad: participantMap.get(item.participante_id)?.localidad || 'Sin localidad',
      sexo: participantMap.get(item.participante_id)?.sexo || '',
    }]));
    setFinanceEnrollments([...enrollmentMap.values()]);
    setFinanceFeeConfigs(feeConfigRows || []);
    const activeCycleForFee = financeCycleId || globalCycleId || cycles.find((item) => item.anio === 2026)?.id || cycles[0]?.id || '';
    const activeFeeConfig = (feeConfigRows || []).find((item) => item.ciclo_id === activeCycleForFee);
    setFinanceGeneralFeeAmount(String(activeFeeConfig?.monto_general ?? 4000));
    setFinanceFees((feeRows || []).map((fee) => ({ ...fee, enrollment: enrollmentMap.get(fee.inscripcion_id) })));
    setFinancePayments(paymentRows || []);
    setFinanceMovements(movementRows || []);
    setFinanceLoading(false);
  }

  useEffect(() => {
    if (activeModule === 'Finanzas' && profile?.activo
      && ['coordinacion_general', 'finanzas'].includes(profile.rol)) {
      loadFinanceData();
    }
  }, [activeModule, profile, globalCycleId]);


  async function loadReportData() {
    setReportLoading(true);
    setReportError('');
    const [
      { data: cycles, error: cyclesError },
      { data: participants, error: participantsError },
      { data: churches, error: churchesError },
      { data: levels, error: levelsError },
      { data: enrollments, error: enrollmentsError },
      { data: fees, error: feesError },
      { data: payments, error: paymentsError },
      { data: movements, error: movementsError },
      { data: studyGroups, error: studyGroupsError },
      { data: cabanas, error: cabanasError },
      { data: cabanaGroups, error: cabanaGroupsError },
      { data: cabanaPeople, error: cabanaPeopleError },
      { data: cabanaChildren, error: cabanaChildrenError },
    ] = await Promise.all([
      supabase.from('ciclos_escolares').select('id, anio, estado').order('anio', { ascending: false }),
      supabase.from('participantes').select('id, codigo, nombre_completo, iglesia_id, tipo_participante, fecha_nacimiento, sexo, telefono, correo_registro, escolaridad_formulario, necesita_libro, dieta_especial, formulario_directrices_firmado, sistema_educativo, anio_escolar, semestre, activo, created_at'),
      supabase.from('iglesias').select('id, nombre, activa').order('nombre', { ascending: true }),
      ['coordinacion_general', 'consulta'].includes(profile?.rol) ? supabase.from('niveles').select('id, numero, nombre, activo').order('numero', { ascending: true }) : Promise.resolve({ data: [], error: null }),
      supabase.from('inscripciones').select('id, participante_id, ciclo_id, nivel_id, tipo_inscripcion, tipo_participacion, estado').neq('estado', 'retirado'),
      profile?.rol === 'consulta' ? Promise.resolve({ data: [], error: null }) : supabase.from('cuotas_inscripcion').select('id, inscripcion_id, monto_final'),
      profile?.rol === 'consulta' ? Promise.resolve({ data: [], error: null }) : supabase.from('pagos_cuotas').select('id, cuota_inscripcion_id, monto, mora, fecha_pago'),
      profile?.rol === 'consulta' ? Promise.resolve({ data: [], error: null }) : supabase.from('movimientos_financieros').select('id, ciclo_id, tipo, concepto, monto, fecha'),
      ['coordinacion_general', 'consulta'].includes(profile?.rol) ? supabase.from('grupos_estudio').select('id,ciclo_id,nivel_numero,nivel_nombre,sexo,nombre,numero,historico,grupo_estudio_integrantes(id,participante_id,nombre_integrante,tipo_integrante)').order('nivel_numero').order('sexo').order('numero') : Promise.resolve({ data: [], error: null }),
      ['coordinacion_general', 'consulta'].includes(profile?.rol) ? supabase.from('cabanas').select('id,ciclo_id,nombre,sexo,capacidad,notas').order('nombre') : Promise.resolve({ data: [], error: null }),
      ['coordinacion_general', 'consulta'].includes(profile?.rol) ? supabase.from('cabana_grupos').select('id,ciclo_id,cabana_id,grupo_id') : Promise.resolve({ data: [], error: null }),
      ['coordinacion_general', 'consulta'].includes(profile?.rol) ? supabase.from('cabana_servidores').select('id,ciclo_id,cabana_id,participante_id,grupo_id,nombre_integrante,tipo_integrante,habitacion') : Promise.resolve({ data: [], error: null }),
      ['coordinacion_general', 'consulta'].includes(profile?.rol) ? supabase.from('ninos_acompanantes').select('id,ciclo_id,nombre_completo,edad,sexo,iglesia_id,responsable_nombre,cabana_id,habitacion,activo').eq('activo',true) : Promise.resolve({ data: [], error: null }),
    ]);
    if (cyclesError || participantsError || churchesError || levelsError || enrollmentsError || (profile?.rol !== 'consulta' && (feesError || paymentsError || movementsError)) || studyGroupsError || cabanasError || cabanaGroupsError || cabanaPeopleError || cabanaChildrenError) {
      setReportError('No se pudieron cargar todos los datos para los reportes. Verifica los permisos de acceso e inténtalo nuevamente.');
    } else {
      setReportCycles(cycles || []);
      setReportCycleId((current) => current || cycles?.[0]?.id || '');
      setReportParticipants(participants || []);
      setReportChurches(churches || []);
      setReportLevels(levels || []);
      setReportEnrollments(enrollments || []);
      setReportFees(fees || []);
      setReportPayments(payments || []);
      setReportMovements(movements || []);
      setReportStudyGroups(studyGroups || []);
      setReportCabanas(cabanas || []);
      setReportCabanaGroups(cabanaGroups || []);
      setReportCabanaPeople(cabanaPeople || []);
      setReportCabanaChildren(cabanaChildren || []);
    }
    setReportLoading(false);
  }

  useEffect(() => {
    if (activeModule === 'Reportes' && profile?.activo && ['coordinacion_general', 'finanzas', 'consulta'].includes(profile.rol)) loadReportData();
  }, [activeModule, profile, globalCycleId]);

  const reportCycle = reportCycles.find((cycle) => cycle.id === reportCycleId);
  const reportCycleEnrollments = reportEnrollments.filter((item) => item.ciclo_id === reportCycleId && item.estado !== 'retirado');
  const reportActiveEnrollmentParticipantIds = new Set(reportCycleEnrollments.map((item) => item.participante_id));
  const reportFamilyParticipantIds = new Set(reportCabanaPeople.filter((item) => item.ciclo_id === reportCycleId && item.participante_id).map((item) => item.participante_id));
  const reportCycleStudyGroups = reportStudyGroups.filter((group) => group.ciclo_id === reportCycleId).map((group) => ({
    ...group,
    grupo_estudio_integrantes: (group.grupo_estudio_integrantes || []).filter((member) => reportActiveEnrollmentParticipantIds.has(member.participante_id) && !reportFamilyParticipantIds.has(member.participante_id))
  })).sort((a,b) => a.nivel_numero-b.nivel_numero || a.sexo.localeCompare(b.sexo) || a.numero-b.numero);
  const reportCabanaSections = reportCabanas.filter((cabana) => cabana.ciclo_id === reportCycleId).map((cabana) => {
    const groupRows = reportCabanaGroups.filter((item) => item.ciclo_id === reportCycleId && item.cabana_id === cabana.id).map((assignment) => {
      const group = reportCycleStudyGroups.find((item) => item.id === assignment.grupo_id);
      const members = group?.grupo_estudio_integrantes || [];
      return { id: assignment.id, room: null, name: group ? `${group.nombre} · Nivel ${group.nivel_numero} · ${group.nivel_nombre}` : 'Grupo asignado', detail: members.map((member) => member.nombre_integrante).join(', ') || 'Sin integrantes registrados', count: members.length, kind: 'group' };
    });
    const peopleRows = reportCabanaPeople.filter((item) => item.ciclo_id === reportCycleId && item.cabana_id === cabana.id && reportActiveEnrollmentParticipantIds.has(item.participante_id)).map((item) => {
      const person = reportParticipants.find((entry) => entry.id === item.participante_id);
      const church = reportChurches.find((entry) => entry.id === person?.iglesia_id);
      return { id: item.id, room: item.habitacion, name: item.nombre_integrante || person?.nombre_completo || 'Participante', detail: `${formatParticipantType(item.tipo_integrante || person?.tipo_participante)} · ${church?.nombre || 'Sin iglesia'}`, count: 1, kind: 'person', sex: person?.sexo || '' };
    });
    const childRows = reportCabanaChildren.filter((item) => item.ciclo_id === reportCycleId && item.cabana_id === cabana.id && item.activo).map((item) => {
      return { id: item.id, room: item.habitacion, name: item.nombre_completo, detail: `${item.edad} años`, count: 1, kind: 'child', sex: item.sexo || '', age: Number(item.edad) || 0 };
    });
    const rows = [...groupRows, ...peopleRows, ...childRows].sort((a,b) => {
      const roomA = a.room || 0; const roomB = b.room || 0;
      if (roomA !== roomB) return roomA - roomB;
      if (Number(roomA) === 3) return a.name.localeCompare(b.name, 'es');
      const order = row => row.kind === 'child' ? 2 : row.sex === 'M' ? 0 : row.sex === 'F' ? 1 : 2;
      const orderDiff = order(a) - order(b);
      if (orderDiff) return orderDiff;
      if (a.kind === 'child' && b.kind === 'child') return (b.age || 0) - (a.age || 0) || a.name.localeCompare(b.name, 'es');
      return a.name.localeCompare(b.name, 'es');
    });
    const roomMap = new Map();
    rows.forEach((row) => {
      const roomKey = row.room == null ? (row.kind === 'group' ? 'groups' : 'unassigned') : String(row.room);
      if (!roomMap.has(roomKey)) roomMap.set(roomKey, { key: roomKey, label: roomKey === 'groups' ? 'Grupos de estudio' : roomKey === 'unassigned' ? 'Sin habitación' : `Habitación ${roomKey}`, rows: [] });
      roomMap.get(roomKey).rows.push(row);
    });
    const roomSections = [...roomMap.values()].sort((a,b) => {
      if (a.key === 'groups') return 1;
      if (b.key === 'groups') return -1;
      if (a.key === 'unassigned') return 1;
      if (b.key === 'unassigned') return -1;
      return Number(a.key) - Number(b.key);
    });
    return { cabana, rows, roomSections, occupied: rows.reduce((total, row) => total + row.count, 0) };
  });
  const reportEnrollmentByParticipant = new Map(reportCycleEnrollments.map((item) => [item.participante_id, item]));
  const reportActiveParticipants = reportParticipants.filter((item) => item.activo !== false && reportEnrollmentByParticipant.has(item.id));
  const reportFilteredParticipants = reportActiveParticipants
    .filter((person) => {
      const enrollment = reportEnrollmentByParticipant.get(person.id);
      if (!enrollment) return false;
      if (reportFilterChurch !== 'todos' && person.iglesia_id !== reportFilterChurch) return false;
      if (reportFilterLevel === 'sin-nivel' && enrollment.nivel_id) return false;
      if (reportFilterLevel !== 'todos' && reportFilterLevel !== 'sin-nivel' && enrollment.nivel_id !== reportFilterLevel) return false;
      if (reportFilterType !== 'todos' && person.tipo_participante !== reportFilterType) return false;
      if (reportFilterStatus !== 'todos' && enrollment.estado !== reportFilterStatus) return false;
      return true;
    })
    .sort((a, b) => (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es'));
  const reportLocalitySummary = reportChurches.map((church) => ({
    localidad: church.nombre,
    participantes: reportActiveParticipants.filter((item) => item.iglesia_id === church.id).length,
    inscritos: reportCycleEnrollments.filter((item) => reportParticipants.find((person) => person.id === item.participante_id)?.iglesia_id === church.id).length,
  })).filter((item) => item.participantes || item.inscritos);
  const reportLevelSummary = reportLevels.map((level) => ({
    nivel: formatLevelName(level.nombre),
    cantidad: reportCycleEnrollments.filter((item) => item.nivel_id === level.id).length,
  })).filter((item) => item.cantidad > 0);
  const reportBreakdownLevel = reportBreakdown.type === 'nivel'
    ? reportLevels.find((level) => level.id === reportBreakdown.id)
    : null;
  const reportBreakdownChurch = reportBreakdown.type === 'localidad'
    ? reportChurches.find((church) => church.id === reportBreakdown.id)
    : null;
  const reportBreakdownRows = reportCycleEnrollments
    .filter((enrollment) => {
      if (reportBreakdown.type === 'nivel') return enrollment.nivel_id === reportBreakdown.id;
      if (reportBreakdown.type === 'localidad') {
        const person = reportParticipants.find((item) => item.id === enrollment.participante_id);
        return person?.iglesia_id === reportBreakdown.id;
      }
      return false;
    })
    .map((enrollment) => {
      const person = reportParticipants.find((item) => item.id === enrollment.participante_id);
      return person ? { ...person, enrollment } : null;
    })
    .filter(Boolean)
    .sort((a, b) => {
      const churchA = reportChurches.find((item) => item.id === a.iglesia_id)?.nombre || '';
      const churchB = reportChurches.find((item) => item.id === b.iglesia_id)?.nombre || '';
      return (reportBreakdown.type === 'nivel' ? churchA.localeCompare(churchB, 'es') : 0)
        || (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es');
    });
  const reportBreakdownGroups = reportBreakdown.type === 'nivel'
    ? [...new Set(reportBreakdownRows.map((person) => person.iglesia_id || 'sin-localidad'))].map((churchId) => ({
        id: churchId,
        nombre: reportChurches.find((item) => item.id === churchId)?.nombre || 'Sin localidad',
        people: reportBreakdownRows.filter((person) => (person.iglesia_id || 'sin-localidad') === churchId),
      }))
    : [];

  const reportTypeSummary = ['joven', 'servidor', 'entrenante', 'mensajero', 'cocina'].map((type) => ({
    tipo: type.charAt(0).toUpperCase() + type.slice(1),
    cantidad: reportActiveParticipants.filter((person) => person.tipo_participante === type).length,
  })).filter((item) => item.cantidad > 0);
  const reportSexSummary = [
    { sexo: 'Hermanas', cantidad: reportActiveParticipants.filter((person) => person.sexo === 'F').length },
    { sexo: 'Hermanos', cantidad: reportActiveParticipants.filter((person) => person.sexo === 'M').length },
    { sexo: 'Sin dato', cantidad: reportActiveParticipants.filter((person) => !['F', 'M'].includes(person.sexo)).length },
  ].filter((item) => item.cantidad > 0);
  const reportYouthByBook = reportLevels.map((level) => {
    const members = reportActiveParticipants.filter((person) =>
      person.tipo_participante === 'joven' && reportEnrollmentByParticipant.get(person.id)?.nivel_id === level.id
    );
    return {
      nivel: formatLevelName(level.nombre),
      hermanas: members.filter((person) => person.sexo === 'F').length,
      hermanos: members.filter((person) => person.sexo === 'M').length,
      sinDato: members.filter((person) => !['F', 'M'].includes(person.sexo)).length,
      total: members.length,
    };
  });
  const reportYouthByBookTotals = reportYouthByBook.reduce((totals, row) => ({
    hermanas: totals.hermanas + row.hermanas,
    hermanos: totals.hermanos + row.hermanos,
    sinDato: totals.sinDato + row.sinDato,
    total: totals.total + row.total,
  }), { hermanas: 0, hermanos: 0, sinDato: 0, total: 0 });
  // Libros necesarios: todos los jóvenes y entrenantes inscritos con nivel asignado.
  // Los servidores, cocina y mensajeros no se incluyen en este cálculo.
  const reportBooksNeededByLevel = reportLevels.map((level) => ({
    nivel: formatLevelName(level.nombre),
    cantidad: reportActiveParticipants.filter((person) =>
      ['joven', 'entrenante'].includes(person.tipo_participante) &&
      reportEnrollmentByParticipant.get(person.id)?.nivel_id === level.id
    ).length,
  }));
  const reportBooksNeededWithoutLevel = reportActiveParticipants.filter((person) =>
    ['joven', 'entrenante'].includes(person.tipo_participante) &&
    !reportEnrollmentByParticipant.get(person.id)?.nivel_id
  ).length;
  const reportBooksNeededTotal = reportBooksNeededByLevel.reduce((total, row) => total + row.cantidad, 0) + reportBooksNeededWithoutLevel;
  const reportYouthByLocality = reportChurches.map((church) => {
    const members = reportActiveParticipants.filter((person) => person.tipo_participante === 'joven' && person.iglesia_id === church.id);
    const byBook = reportLevels.map((level) => members.filter((person) => reportEnrollmentByParticipant.get(person.id)?.nivel_id === level.id).length);
    return { localidad: church.nombre, byBook, total: byBook.reduce((sum, count) => sum + count, 0) };
  }).filter((row) => row.total > 0);
  const reportYouthByLocalityTotals = reportYouthByLocality.reduce((totals, row) => ({
    byBook: totals.byBook.map((count, index) => count + row.byBook[index]),
    total: totals.total + row.total,
  }), { byBook: reportLevels.map(() => 0), total: 0 });
  const reportServersBySex = [
    { sexo: 'Hermanas', cantidad: reportActiveParticipants.filter((person) => ['servidor', 'entrenante'].includes(person.tipo_participante) && person.sexo === 'F').length },
    { sexo: 'Hermanos', cantidad: reportActiveParticipants.filter((person) => ['servidor', 'entrenante'].includes(person.tipo_participante) && person.sexo === 'M').length },
    { sexo: 'Sin dato', cantidad: reportActiveParticipants.filter((person) => ['servidor', 'entrenante'].includes(person.tipo_participante) && !['F', 'M'].includes(person.sexo)).length },
  ];
  const reportServersTotal = reportServersBySex.reduce((total, row) => total + row.cantidad, 0);
  const reportSpecialDietParticipants = reportActiveParticipants
    .filter((person) => reportEnrollmentByParticipant.has(person.id) && person.dieta_especial?.trim() && !/^ninguna$/i.test(person.dieta_especial.trim()))
    .map((person) => ({
      nombre: person.nombre_completo,
      localidad: reportChurches.find((church) => church.id === person.iglesia_id)?.nombre || 'Sin localidad',
      tipo: person.tipo_participante || '',
      indicacion: person.dieta_especial.trim(),
    }))
    .sort((a, b) => a.localidad.localeCompare(b.localidad, 'es') || a.nombre.localeCompare(b.nombre, 'es'));
  const reportEnrollmentStatusSummary = [...new Set(reportCycleEnrollments.map((item) => item.estado).filter(Boolean))].map((status) => ({
    estado: status.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()),
    cantidad: reportCycleEnrollments.filter((item) => item.estado === status).length,
  }));
  const reportCycleFees = reportFees.filter((fee) => reportCycleEnrollments.some((item) => item.id === fee.inscripcion_id));
  const reportCycleFeeIds = new Set(reportCycleFees.map((fee) => fee.id));
  const reportCyclePayments = reportPayments.filter((payment) => reportCycleFeeIds.has(payment.cuota_inscripcion_id));
  const reportTotalFees = reportCycleFees.reduce((sum, fee) => sum + Number(fee.monto_final || 0), 0);
  const reportTotalPaid = reportCyclePayments.reduce((sum, payment) => sum + Number(payment.monto || 0) + Number(payment.mora || 0), 0);
  const reportOtherIncome = reportMovements.filter((item) => item.ciclo_id === reportCycleId && item.tipo !== 'gasto').reduce((sum, item) => sum + Number(item.monto || 0), 0);
  const reportExpenses = reportMovements.filter((item) => item.ciclo_id === reportCycleId && item.tipo === 'gasto').reduce((sum, item) => sum + Number(item.monto || 0), 0);
  const reportIncome = reportTotalPaid + reportOtherIncome;

  function openReportPreview(sectionId, title, autoPrint = false) {
    const section = document.getElementById(sectionId);
    if (!section) return;
    const previewWindow = window.open('', '_blank');
    if (!previewWindow) return;
    const stylesheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => `<link rel="stylesheet" href="${link.href}">`).join('');
    const inlineStyles = [...document.querySelectorAll('style')].map(style => style.outerHTML).join('');
    const reportContent = section.cloneNode(true);
    // La vista previa se abre en otra ventana: marcar la sección como área imprimible
    // evita que las reglas globales de impresión oculten reportes sin esa clase.
    reportContent.classList.add('report-print-area');
    reportContent.querySelectorAll('.report-preview-actions, button, .finance-toolbar, .participant-fields, .auth-error').forEach(element => element.remove());
    previewWindow.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${stylesheets}${inlineStyles}<style>
      body{background:#fff!important;padding:24px!important}
      .preview-actions{display:flex;justify-content:flex-end;gap:10px;margin:0 auto 18px;max-width:1100px}
      .preview-actions button{border:0;border-radius:7px;padding:10px 16px;background:#29483d;color:#fff;font-weight:600;cursor:pointer}
      .preview-actions button.secondary{background:#e9eeeb;color:#29483d}
      .preview-document{max-width:1100px;margin:0 auto}
      @media print{body{padding:0!important}.preview-actions{display:none!important}.preview-document{max-width:none}}
    </style></head><body><div class="preview-actions"><button class="secondary" onclick="if(window.opener&&!window.opener.closed){window.opener.focus();window.close();}else if(document.referrer){window.location.replace(document.referrer);}else{window.close();}">Volver al reporte</button><button onclick="window.print()">Guardar como PDF</button></div><main class="preview-document">${reportContent.outerHTML}</main></body></html>`);
    previewWindow.document.close();
    previewWindow.focus();
    if (autoPrint) previewWindow.setTimeout(() => previewWindow.print(), 500);
  }

  function openStudyGroupDeliveryPreview() {
    const previewWindow = window.open('', '_blank');
    if (!previewWindow) return;
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    const groups = [...reportCycleStudyGroups]
      .filter(group => (group.grupo_estudio_integrantes || []).length > 0)
      .sort((a,b) => Number(a.nivel_numero)-Number(b.nivel_numero) || a.sexo.localeCompare(b.sexo) || Number(a.numero)-Number(b.numero));
    const groupHtml = groups.map(group => {
      const members = [...(group.grupo_estudio_integrantes || [])].sort((a,b) =>
        (['servidor','entrenante'].includes(a.tipo_integrante) ? 0 : 1) -
        (['servidor','entrenante'].includes(b.tipo_integrante) ? 0 : 1) ||
        (a.nombre_integrante || '').localeCompare(b.nombre_integrante || '', 'es')
      );
      const rows = members.map(member => {
        const person = reportParticipants.find(item => item.id === member.participante_id);
        const church = reportChurches.find(item => item.id === person?.iglesia_id);
        const grade = person?.anio_escolar || person?.escolaridad_formulario || 'No registrado';
        return '<tr><td>' + escapeHtml(person?.nombre_completo || member.nombre_integrante) + '</td><td>' + escapeHtml(church?.nombre || 'Sin iglesia registrada') + '</td><td>' + escapeHtml(grade) + '</td></tr>';
      }).join('');
      return '<section class="group-sheet"><h2>Nivel ' + escapeHtml(group.nivel_numero) + ' · ' + escapeHtml(formatLevelName(group.nivel_nombre)) + ' · ' + escapeHtml(group.nombre) + '</h2><p class="group-sex">' + (group.sexo === 'F' ? 'HERMANAS' : 'HERMANOS') + ' · ' + members.length + ' integrantes</p><table><thead><tr><th>Nombre completo</th><th>Iglesia</th><th>Grado escolar</th></tr></thead><tbody>' + rows + '</tbody></table></section>';
    }).join('');
    const stylesheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => '<link rel="stylesheet" href="' + link.href + '">').join('');
    previewWindow.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Listado para servidores</title>' + stylesheets + '<style>body{background:#fff!important;padding:24px!important;font-family:Arial,sans-serif;color:#29483d}.preview-actions{display:flex;justify-content:flex-end;gap:10px;margin:0 auto 18px;max-width:1100px}.preview-actions button{border:0;border-radius:7px;padding:10px 16px;background:#29483d;color:#fff;font-weight:600;cursor:pointer}.preview-actions .secondary{background:#e9eeeb;color:#29483d}.document{max-width:1100px;margin:auto}.document h1{font-size:22px;margin:0 0 5px}.document .subtitle{color:#718078;margin:0 0 18px;font-size:12px}.group-sheet{border:1px solid #dfe7df;border-radius:8px;padding:14px;margin:0 0 14px;break-inside:avoid;page-break-inside:avoid}.group-sheet h2{font-size:15px;margin:0 0 5px}.group-sex{font-size:10px;font-weight:700;letter-spacing:.06em;color:#718078;margin:0 0 9px}.group-sheet table{width:100%;border-collapse:collapse;table-layout:fixed}.group-sheet th,.group-sheet td{text-align:left;padding:6px 8px;border-bottom:1px solid #e8ede8;font-size:11px;overflow-wrap:anywhere}.group-sheet th{background:#f3f6f3;color:#52685c;font-size:10px}.group-sheet th:first-child{width:43%}.group-sheet th:nth-child(2){width:32%}@media print{body{padding:0!important}.preview-actions{display:none!important}.group-sheet{break-inside:avoid;page-break-inside:avoid}body *{visibility:hidden!important}.server-roster-print-area,.server-roster-print-area *{visibility:visible!important}.server-roster-print-area{position:absolute!important;left:0!important;top:0!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;background:#fff!important}}</style></head><body><div class="preview-actions"><button class="secondary" onclick="if(window.opener&&!window.opener.closed){window.opener.focus();window.close()}else{window.close()}">Volver</button><button onclick="window.print()">Imprimir / Guardar PDF</button></div><main class="document server-roster-print-area"><h1>Listado de grupos para servidores</h1><p class="subtitle">Escuela de la Verdad · Año ' + escapeHtml(reportCycle?.anio || '') + '</p>' + (groupHtml || '<p>No hay grupos con integrantes registrados.</p>') + '</main></body></html>');
    previewWindow.document.close();
    previewWindow.focus();
  }

  function reportPreviewButtons(sectionId, title) {
    return <div className="report-preview-actions">
      <button className="text-button" type="button" onClick={() => openReportPreview(sectionId, title, false)}>Vista previa</button>
      <button className="text-button" type="button" onClick={() => openReportPreview(sectionId, title, true)}>Exportar PDF</button>
    </div>;
  }

  function exportReports() {
    const workbook = XLSX.utils.book_new();
    const participantRows = reportActiveParticipants.map((person) => {
      const enrollment = reportEnrollmentByParticipant.get(person.id);
      return {
        Código: person.codigo || '',
        'Nombre completo': person.nombre_completo || '',
        Localidad: reportChurches.find((church) => church.id === person.iglesia_id)?.nombre || 'Sin localidad',
        'Asiste como': person.tipo_participante || '',
        'Fecha de nacimiento': person.fecha_nacimiento || '',
        Edad: calculateAge(person.fecha_nacimiento) ?? '',
        Sexo: person.sexo === 'F' ? 'Hermana' : person.sexo === 'M' ? 'Hermano' : '',
        Teléfono: person.telefono || '',
        'Sistema educativo': person.sistema_educativo || '',
        'Año escolar': person.anio_escolar || '',
        Semestre: person.semestre || '',
        'Necesita libro': person.necesita_libro ? 'Sí' : 'No',
        'Directrices firmadas': person.formulario_directrices_firmado ? 'Sí' : 'No',
        'Dieta especial / indicación de salud': person.dieta_especial || '',
        'Estado del registro': person.activo === false ? 'Inactivo' : 'Activo',
        Inscrito: enrollment ? 'Sí' : 'No',
        Nivel: reportLevels.find((level) => level.id === enrollment?.nivel_id)?.nombre || '',
        'Estado de inscripción': enrollment?.estado || '',
        'Fecha de registro': person.created_at ? new Date(person.created_at).toLocaleDateString('es-HN') : '',
      };
    });
    const filteredParticipantRows = reportFilteredParticipants.map((person) => {
      const enrollment = reportEnrollmentByParticipant.get(person.id);
      return {
        Código: person.codigo || '',
        Participante: person.nombre_completo || '',
        Localidad: reportChurches.find((church) => church.id === person.iglesia_id)?.nombre || 'Sin localidad',
        'Asiste como': person.tipo_participante || '',
        Nivel: reportLevels.find((level) => level.id === enrollment?.nivel_id)?.nombre || '',
        'Estado de inscripción': enrollment?.estado || '',
        Sexo: person.sexo === 'F' ? 'Hermana' : person.sexo === 'M' ? 'Hermano' : '',
        Teléfono: person.telefono || '',
      };
    });
    if (profile?.rol === 'coordinacion_general' || profile?.rol === 'consulta') {
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(participantRows), 'Ficha participantes');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(filteredParticipantRows), 'Listado filtrado');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportLocalitySummary), 'Por localidad');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportLevelSummary), 'Por nivel');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportTypeSummary), 'Por tipo');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportSexSummary), 'Por sexo');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportYouthByBook.map((row) => ({ Libro: row.nivel, Hermanas: row.hermanas, Hermanos: row.hermanos, 'Sin dato': row.sinDato, Total: row.total }))), 'Jóvenes por libro y sexo');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportServersBySex), 'Servidores por sexo');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportYouthByLocality.map((row) => Object.fromEntries([['Localidad', row.localidad], ...reportLevels.map((level, index) => [formatLevelName(level.nombre), row.byBook[index]]), ['Total', row.total]]))), 'Jóvenes por localidad');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
        ...reportBooksNeededByLevel.map((row) => ({ Nivel: row.nivel, 'Personas que necesitan libro': row.cantidad })),
        { Nivel: 'Sin nivel asignado', 'Personas que necesitan libro': reportBooksNeededWithoutLevel },
        { Nivel: 'TOTAL', 'Personas que necesitan libro': reportBooksNeededTotal },
      ]), 'Libros necesarios por nivel');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportEnrollmentStatusSummary), 'Estado inscripciones');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(reportSpecialDietParticipants.map((person) => ({ Participante: person.nombre, Localidad: person.localidad, 'Asiste como': person.tipo, 'Dieta especial': person.indicacion }))), 'Dieta especial');
    }
    const studyGroupRows = reportCycleStudyGroups.flatMap((group) =>
      (group.grupo_estudio_integrantes || []).map((member) => ({
        Nivel: formatLevelName(group.nivel_nombre) || '',
        Grupo: group.nombre || '',
        Sexo: group.sexo === 'F' ? 'Hermana' : group.sexo === 'M' ? 'Hermano' : '',
        Integrante: member.nombre_integrante || '',
        'Tipo de integrante': member.tipo_integrante || '',
        Histórico: group.historico ? 'Sí' : 'No',
      }))
    );
    if (profile?.rol === 'coordinacion_general' || profile?.rol === 'consulta') {
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(studyGroupRows), 'Integrantes grupos');
    }
    const financeRows = [
      { Concepto: 'Cuotas asignadas', Monto: reportTotalFees },
      { Concepto: 'Abonos recibidos', Monto: reportTotalPaid },
      { Concepto: 'Saldo pendiente de cuotas', Monto: Math.max(0, reportTotalFees - reportTotalPaid) },
      { Concepto: 'Ofrendas y otros ingresos', Monto: reportOtherIncome },
      { Concepto: 'Total de ingresos', Monto: reportIncome },
      { Concepto: 'Gastos', Monto: reportExpenses },
      { Concepto: 'Saldo neto', Monto: reportIncome - reportExpenses },
    ];
    if (profile?.rol !== 'consulta') XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(financeRows), 'Resumen financiero');
    XLSX.writeFile(workbook, 'Reportes_Escuela_de_la_Verdad_' + (reportCycle?.anio || 'general') + '.xlsx');
  }

  async function handleFinanceMovement(event) {
    event.preventDefault();
    const amount = Number(financeAmount);
    if (!financeCycleId || !financeConcept.trim() || !Number.isFinite(amount) || amount <= 0) return;
    setFinanceSaving(true);
    setFinanceError('');
    const { error: saveError } = await supabase.from('movimientos_financieros').insert({
      ciclo_id: financeCycleId,
      tipo: financeMovementType,
      concepto: financeConcept.trim(),
      monto: amount,
      fecha: financeDate,
      metodo: financeMethod,
      referencia: financeReference.trim() || null,
      observaciones: financeNotes.trim() || null,
    });
    if (saveError) {
      setFinanceError('No se pudo guardar el movimiento. Revisa los permisos y los datos ingresados.');
    } else {
      setFinanceConcept('');
      setFinanceAmount('');
      setFinanceReference('');
      setFinanceNotes('');
      await loadFinanceData();
    }
    setFinanceSaving(false);
  }

  async function handleSaveGeneralFeeConfig(event) {
    event.preventDefault();
    const amount = Number(financeGeneralFeeAmount);
    if (!financeCycleId || !Number.isFinite(amount) || amount <= 0) {
      setFinanceError('Ingresa una cuota general válida y selecciona un año.');
      return;
    }
    setFinanceSavingFeeConfig(true);
    setFinanceError('');
    const { error: saveError } = await supabase.from('configuracion_cuotas').upsert(
      { ciclo_id: financeCycleId, monto_general: amount },
      { onConflict: 'ciclo_id' }
    );
    if (saveError) {
      setFinanceError('No se pudo guardar la cuota general. Verifica los permisos del perfil.');
    } else {
      await loadFinanceData();
      setShowFinanceFeeConfig(false);
    }
    setFinanceSavingFeeConfig(false);
  }

  async function handleAssignStandardFees() {
    if (!financeCycleId) return;
    const config = financeFeeConfigs.find((item) => item.ciclo_id === financeCycleId);
    const generalAmount = Number(config?.monto_general);
    if (!config || !Number.isFinite(generalAmount) || generalAmount <= 0) {
      setFinanceError('Primero debe configurarse una cuota general válida para este año.');
      return;
    }
    const existingEnrollmentIds = new Set(financeFees.map((fee) => fee.inscripcion_id));
    const pendingAssignments = financeEnrollments.filter((item) =>
      item.ciclo_id === financeCycleId
      && item.estado !== 'retirado'
      && ['joven', 'servidor'].includes(item.tipo_inscripcion)
      && !existingEnrollmentIds.has(item.id)
    );
    if (pendingAssignments.length === 0) {
      setFinanceError('No hay Jóvenes o Servidores pendientes de asignación de cuota en este año.');
      return;
    }
    setFinanceAssigningFees(true);
    setFinanceError('');
    const { error: insertError } = await supabase.from('cuotas_inscripcion').insert(
      pendingAssignments.map((item) => ({ inscripcion_id: item.id, monto_base: generalAmount, monto_final: generalAmount }))
    );
    if (insertError) {
      setFinanceError('No se pudieron asignar todas las cuotas. No se modificaron las cuotas que ya existían; verifica los permisos e inténtalo de nuevo.');
    } else {
      await loadFinanceData();
    }
    setFinanceAssigningFees(false);
  }

  async function handleFinancePayment(event) {
    event.preventDefault();
    const amount = Number(financePaymentAmount);
    const mora = Number(financePaymentMora || 0);
    if (!financePaymentQuota || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(mora) || mora < 0) return;
    setFinanceSaving(true);
    setFinanceError('');
    const { error: saveError } = await supabase.from('pagos_cuotas').insert({
      cuota_inscripcion_id: financePaymentQuota,
      monto: amount,
      mora,
      fecha_pago: financePaymentDate,
      metodo: financePaymentMethod,
      referencia: financePaymentReference.trim() || null,
    });
    if (saveError) {
      setFinanceError('No se pudo registrar el abono. Comprueba que la cuota exista y que el monto sea válido.');
    } else {
      setFinancePaymentQuota('');
      setFinancePaymentAmount('');
      setFinancePaymentMora('0');
      setFinancePaymentDate('');
      setFinancePaymentReference('');
      await loadFinanceData();
    }
    setFinanceSaving(false);
  }

  // Las inscripciones anuladas y sus pagos asociados se excluyen de los totales financieros del año.
  const financeCycleFees = financeFees.filter((fee) => fee.enrollment?.ciclo_id === financeCycleId && fee.enrollment?.estado !== 'retirado');
  const financeFilteredCycleFees = financeCycleFees.filter((fee) => !financeBalancesLocalityId || fee.enrollment?.iglesia_id === financeBalancesLocalityId);
  const financeUnassignedStandardCount = financeEnrollments.filter((item) => item.ciclo_id === financeCycleId && item.estado !== 'retirado' && ['joven', 'servidor'].includes(item.tipo_inscripcion) && !financeFees.some((fee) => fee.inscripcion_id === item.id)).length;
  const financeCycleMovements = financeMovements.filter((item) => item.ciclo_id === financeCycleId);
  const financeCyclePayments = financePayments.filter((payment) => financeCycleFees.some((fee) => fee.id === payment.cuota_inscripcion_id));
  const financePaidByQuota = new Map(financeCyclePayments.reduce((map, payment) => {
    map.set(payment.cuota_inscripcion_id, (map.get(payment.cuota_inscripcion_id) || 0) + Number(payment.monto || 0) + Number(payment.mora || 0));
    return map;
  }, new Map()));
  const financePendingFees = financeCycleFees.filter((fee) => Number(fee.monto_final || 0) - (financePaidByQuota.get(fee.id) || 0) > 0 && (!financeLocalityId || fee.enrollment?.iglesia_id === financeLocalityId));
  const financeTotalFees = financeCycleFees.reduce((sum, fee) => sum + Number(fee.monto_final || 0), 0);
  const financeTotalPaid = financeCyclePayments.reduce((sum, payment) => sum + Number(payment.monto || 0) + Number(payment.mora || 0), 0);
  const financeBalance = financeCycleFees.reduce((sum, fee) => sum + Math.max(0, Number(fee.monto_final || 0) - (financePaidByQuota.get(fee.id) || 0)), 0);
  const financeReportRows = financeCycleFees
    .map((fee) => {
      const pagado = financePaidByQuota.get(fee.id) || 0;
      const asignado = Number(fee.monto_final || 0);
      return { ...fee, asignado, pagado, pendiente: Math.max(0, asignado - pagado) };
    })
    .filter((fee) => fee.asignado > 0)
    .filter((fee) => !financeReportLocalityId || fee.enrollment?.iglesia_id === financeReportLocalityId)
    .filter((fee) => !financeReportSex || fee.enrollment?.sexo === financeReportSex);
  const financePaidReportRows = financeReportRows.filter((fee) => fee.pendiente <= 0);
  const financePendingReportRows = financeReportRows.filter((fee) => fee.pendiente > 0);
  const financeFormatMoney = (value) => 'L ' + Number(value || 0).toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function printFinanceFeeReport(kind) {
    const rows = kind === 'paid' ? financePaidReportRows : financePendingReportRows;
    const title = kind === 'paid' ? 'Reporte de cuotas pagadas' : 'Reporte de cuotas pendientes';
    const totalAssigned = rows.reduce((sum, row) => sum + row.asignado, 0);
    const totalPaid = rows.reduce((sum, row) => sum + row.pagado, 0);
    const totalPending = rows.reduce((sum, row) => sum + row.pendiente, 0);
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    const bodyRows = rows.map((row) => {
      const person = escapeHtml(row.enrollment?.participante || 'Participante');
      const locality = escapeHtml(row.enrollment?.localidad || 'Sin localidad');
      const sex = row.enrollment?.sexo === 'F' ? 'Hermana' : row.enrollment?.sexo === 'M' ? 'Hermano' : '—';
      return '<tr><td>' + person + '</td><td>' + locality + '</td><td>' + sex + '</td><td>' + financeFormatMoney(row.asignado) + '</td><td>' + financeFormatMoney(row.pagado) + '</td><td>' + financeFormatMoney(row.pendiente) + '</td></tr>';
    }).join('');
    const popup = window.open('', '_blank');
    if (!popup) return;
    popup.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + title + '</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#222}h1{font-size:22px}p{margin:6px 0 18px;color:#555}.totals{display:flex;gap:24px;flex-wrap:wrap;margin:18px 0}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:9px 7px;border-bottom:1px solid #ddd;text-align:left}th{background:#f2f4f3}.actions{margin-bottom:18px}@media print{.actions{display:none}body{padding:0}}</style></head><body><div class="actions"><button onclick="window.print()">Imprimir / Guardar PDF</button></div><h1>' + title + '</h1><p>Año ' + escapeHtml(financeCycles.find((cycle) => cycle.id === financeCycleId)?.anio || '') + '</p><div class="totals"><span>Personas: <b>' + rows.length + '</b></span><span>Cuotas asignadas: <b>' + financeFormatMoney(totalAssigned) + '</b></span><span>Abonado: <b>' + financeFormatMoney(totalPaid) + '</b></span><span>Saldo pendiente: <b>' + financeFormatMoney(totalPending) + '</b></span></div><table><thead><tr><th>Participante</th><th>Iglesia</th><th>Sexo</th><th>Cuota</th><th>Abonado</th><th>Saldo</th></tr></thead><tbody>' + (bodyRows || '<tr><td colspan="6">No hay registros para mostrar.</td></tr>') + '</tbody></table></body></html>');
    popup.document.close();
    popup.focus();
  }
  const financeIncome = financeCycleMovements.filter((item) => item.tipo !== 'gasto').reduce((sum, item) => sum + Number(item.monto || 0), 0);
  const financeExpenses = financeCycleMovements.filter((item) => item.tipo === 'gasto').reduce((sum, item) => sum + Number(item.monto || 0), 0);
  // Caja y banco se calculan con los registros reales del año seleccionado.
  // Las cuotas viven en pagos_cuotas; los demás ingresos y gastos en movimientos_financieros.
  const sumByMethod = (rows, method) => rows
    .filter((item) => item.metodo === method)
    .reduce((sum, item) => sum + Number(item.monto || 0) + Number(item.mora || 0), 0);
  const financeCashPayments = sumByMethod(financeCyclePayments, 'efectivo');
  const financeBankPayments = sumByMethod(financeCyclePayments, 'transferencia');
  const financeCashIncome = sumByMethod(financeCycleMovements.filter((item) => item.tipo !== 'gasto'), 'efectivo');
  const financeBankIncome = sumByMethod(financeCycleMovements.filter((item) => item.tipo !== 'gasto'), 'transferencia');
  const financeCashExpenses = sumByMethod(financeCycleMovements.filter((item) => item.tipo === 'gasto'), 'efectivo');
  const financeBankExpenses = sumByMethod(financeCycleMovements.filter((item) => item.tipo === 'gasto'), 'transferencia');
  const financeOtherMethodNet = financeCyclePayments
    .filter((item) => !['efectivo', 'transferencia'].includes(item.metodo))
    .reduce((sum, item) => sum + Number(item.monto || 0) + Number(item.mora || 0), 0)
    + financeCycleMovements
      .filter((item) => item.tipo !== 'gasto' && !['efectivo', 'transferencia'].includes(item.metodo))
      .reduce((sum, item) => sum + Number(item.monto || 0), 0)
    - financeCycleMovements
      .filter((item) => item.tipo === 'gasto' && !['efectivo', 'transferencia'].includes(item.metodo))
      .reduce((sum, item) => sum + Number(item.monto || 0), 0);
  const financeCashBalance = financeCashPayments + financeCashIncome - financeCashExpenses;
  const financeBankBalance = financeBankPayments + financeBankIncome - financeBankExpenses;
  // El disponible incluye caja, banco y el neto de movimientos registrados con método «Otro».
  const financeAvailableBalance = financeCashBalance + financeBankBalance + financeOtherMethodNet;

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (loginError) {
      setError('No se pudo iniciar sesión. Revisa el correo y la contraseña e inténtalo de nuevo.');
    }
    setSubmitting(false);
  }

  async function handlePasswordRecovery() {
    setError('');
    setResetEmailSent(false);
    if (!email.trim()) {
      setError('Escribe primero tu correo electrónico para enviarte el enlace de recuperación.');
      return;
    }
    setResetEmailSending(true);
    const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/`,
    });
    if (recoveryError) {
      setError('No se pudo enviar el correo de recuperación. Comprueba el correo e inténtalo de nuevo.');
    } else {
      setResetEmailSent(true);
    }
    setResetEmailSending(false);
  }

  async function handleFirstPasswordChange(event) {
    event.preventDefault();
    setFirstPasswordError('');
    if (firstPassword.length < 10 || !/[A-Za-z]/.test(firstPassword) || !/[0-9]/.test(firstPassword)) {
      setFirstPasswordError('La nueva contraseña debe tener al menos 10 caracteres, una letra y un número.');
      return;
    }
    if (firstPassword !== confirmFirstPassword) {
      setFirstPasswordError('Las contraseñas no coinciden.');
      return;
    }
    setSavingFirstPassword(true);
    let changeError = null;
    let changeMessage = null;
    if (recoveryMode) {
      const { error } = await supabase.auth.updateUser({ password: firstPassword });
      changeError = error;
    } else {
      const { data, error } = await supabase.functions.invoke('administrar-usuarios', {
        body: { action: 'change_password', password: firstPassword },
      });
      changeError = error;
      changeMessage = data?.error;
    }
    if (changeError || changeMessage) {
      setFirstPasswordError(changeMessage || 'No se pudo cambiar la contraseña. Inténtalo de nuevo.');
    } else {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshed?.session) {
        setFirstPasswordError('La contraseña se actualizó, pero no pudimos renovar la sesión. Cierra sesión e ingresa con tu nueva contraseña.');
      } else {
        setSession(refreshed.session);
        setRecoveryMode(false);
        setFirstPassword('');
        setConfirmFirstPassword('');
      }
    }
    setSavingFirstPassword(false);
  }

  async function handleLogout() {
    setError('');
    const { error: logoutError } = await supabase.auth.signOut();
    if (logoutError) setError('No se pudo cerrar la sesión. Intenta de nuevo.');
  }

  if (visitorMode) return <VisitorDemo />;

  if (!isSupabaseConfigured) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <img className="auth-logo" src="/logo-escuela-verdad.png" alt="Logo oficial de Escuela de la Verdad" />
          <p className="eyebrow">SISTEMA DE GESTIÓN · HONDURAS</p>
          <h1>Escuela de la Verdad</h1>
          <p className="motto">DIOS <span>·</span> EDUCACIÓN <span>·</span> CARÁCTER</p>
          <p className="auth-message">La conexión con la base de datos está pendiente de configuración.</p>
        </section>
      </main>
    );
  }

  if (checkingSession) {
    return <main className="auth-shell"><p className="loading-text">Comprobando sesión…</p></main>;
  }

  if (session?.user?.app_metadata?.must_change_password === true || recoveryMode) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <img className="auth-logo" src="/logo-escuela-verdad.png" alt="Logo oficial de Escuela de la Verdad" />
          <p className="eyebrow">{recoveryMode ? 'RECUPERACIÓN DE ACCESO' : 'PRIMER INGRESO'}</p>
          <h1>Escuela de la Verdad</h1>
          <div className="auth-divider" />
          <h2>{recoveryMode ? 'Crea una contraseña nueva' : 'Crea tu contraseña personal'}</h2>
          <p className="auth-description">{recoveryMode ? 'Escribe y confirma la nueva contraseña para recuperar el acceso a tu cuenta.' : 'Esta es una medida de seguridad. Antes de entrar al sistema, reemplaza la contraseña temporal por una contraseña que solo tú conozcas.'}</p>
          <form className="login-form" onSubmit={handleFirstPasswordChange}>
            <label htmlFor="first-password">Nueva contraseña</label>
            <div className="password-field">
              <input id="first-password" type={showFirstPassword ? 'text' : 'password'} autoComplete="new-password" value={firstPassword} onChange={event=>setFirstPassword(event.target.value)} minLength={10} required />
              <button className="password-toggle" type="button" onClick={() => setShowFirstPassword(value => !value)}>{showFirstPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
            <label htmlFor="confirm-first-password">Confirmar nueva contraseña</label>
            <div className="password-field">
              <input id="confirm-first-password" type={showConfirmFirstPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmFirstPassword} onChange={event=>setConfirmFirstPassword(event.target.value)} minLength={10} required />
              <button className="password-toggle" type="button" onClick={() => setShowConfirmFirstPassword(value => !value)}>{showConfirmFirstPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
            <small className="field-hint">Mínimo 10 caracteres, con al menos una letra y un número.</small>
            {firstPasswordError && <p className="auth-error" role="alert">{firstPasswordError}</p>}
            <button className="login-button" type="submit" disabled={savingFirstPassword || !firstPassword || !confirmFirstPassword}>{savingFirstPassword ? 'Actualizando…' : 'Guardar mi contraseña'}</button>
          </form>
          <button className="text-button" type="button" onClick={handleLogout}>Cerrar sesión</button>
        </section>
        <footer className="auth-footer">Escuela de la Verdad · Honduras</footer>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <img className="auth-logo" src="/logo-escuela-verdad.png" alt="Logo oficial de Escuela de la Verdad" />
          <p className="eyebrow">SISTEMA DE GESTIÓN · HONDURAS</p>
          <h1>Escuela de la Verdad</h1>
          <p className="motto">DIOS <span>·</span> EDUCACIÓN <span>·</span> CARÁCTER</p>
          <div className="auth-divider" />
          <h2>Iniciar sesión</h2>
          <p className="auth-description">Ingresa con la cuenta que te asignó Coordinación General.</p>
          <form className="login-form" onSubmit={handleLogin}>
            <label htmlFor="email">Correo electrónico</label>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu correo electrónico" required />
            <label htmlFor="password">Contraseña</label>
            <div className="password-field">
              <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Tu contraseña" required />
              <button className="password-toggle" type="button" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            {resetEmailSent && <p className="auth-success" role="status">Si el correo está registrado, recibirás un enlace para restablecer la contraseña. Revisa también la carpeta de spam.</p>}
            <button className="login-button" type="submit" disabled={submitting}>
              {submitting ? 'Ingresando…' : 'Entrar al sistema'}
            </button>
          </form>
          <button className="text-button" type="button" onClick={handlePasswordRecovery} disabled={resetEmailSending}>{resetEmailSending ? 'Enviando enlace…' : '¿Olvidaste tu contraseña?'}</button>
          <p className="auth-footnote">Si no puedes ingresar, comunícate con Coordinación General.</p>
        </section>
        <footer className="auth-footer">Escuela de la Verdad · Honduras</footer>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <span className="eyebrow">HONDURAS</span>
        <label className="global-cycle-control"><span>Año</span><select aria-label="Año general de la Escuela de la Verdad" value={globalCycleId} onChange={(event) => setGlobalCycleId(event.target.value)}><option value="">Seleccionar</option>{globalCycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.anio}{cycle.anio===2025?' · Histórico':cycle.anio===2026?' · Actual':''}</option>)}</select></label>
        <div className="account-area">
          <span className="account-email">{session.user.email}</span>
          <button className="logout-button" type="button" onClick={handleLogout}>Cerrar sesión</button>
        </div>
      </header>

      <div className="app-layout">
        <aside className="module-sidebar" aria-label="Navegación principal">
          <p className="sidebar-label">MENÚ PRINCIPAL</p>
          <button className={`sidebar-link ${activeModule === '' ? 'active' : ''}`} type="button" onClick={() => setActiveModule('')}>
            <span className="sidebar-link-number">⌂</span><span>Inicio</span>
          </button>
          {modules.filter((module) => ['Iglesias', 'Participantes', 'Inscripciones', 'Finanzas', 'Reportes', 'Grupos de estudio', 'Cabañas', 'Administración de usuarios', 'Niños', 'Registro'].includes(module.title) && (profile?.rol === 'coordinacion_general' || (profile?.rol === 'consulta' && ['Iglesias', 'Participantes', 'Inscripciones', 'Grupos de estudio', 'Cabañas', 'Reportes', 'Niños'].includes(module.title)) || (profile?.rol === 'finanzas' && ['Finanzas', 'Reportes'].includes(module.title)) || (profile?.rol === 'coordinador' && module.title === 'Niños'))).map((module) => (
            <button
              className={`sidebar-link ${activeModule === module.title ? 'active' : ''}`}
              key={module.number}
              type="button"
              onClick={() => setActiveModule(module.title)}
            >
              <span className="sidebar-link-number">{module.number}</span><span>{module.title}</span>
            </button>
          ))}
        </aside>
        <div className="app-main-content">
      {activeModule === 'Administración de usuarios' && profile?.rol === 'coordinacion_general' ? (
        <AdministracionUsuarios onBack={() => setActiveModule('')} currentUserId={session.user.id} />
      ) : activeModule === 'Grupos de estudio' ? (
        <GruposEstudio onBack={() => setActiveModule('')} globalCycleId={globalCycleId} onGlobalCycleChange={setGlobalCycleId} canEdit={profile?.rol === 'coordinacion_general'} />
      ) : activeModule === 'Cabañas' ? (
        <Cabanas onBack={() => setActiveModule('')} globalCycleId={globalCycleId} onGlobalCycleChange={setGlobalCycleId} canEdit={profile?.rol === 'coordinacion_general'} />
      ) : activeModule === 'Niños' ? (
        <NinosAcompanantes onBack={() => setActiveModule('')} globalCycleId={globalCycleId} onGlobalCycleChange={setGlobalCycleId} canEdit={['coordinacion_general', 'coordinador'].includes(profile?.rol)} canReadEnrollmentTotals={profile?.rol !== 'coordinador'} />
      ) : activeModule === 'Registro' && profile?.rol === 'coordinacion_general' ? (
        <Registro onBack={() => setActiveModule('')} globalCycleId={globalCycleId} onGlobalCycleChange={setGlobalCycleId} profile={profile} currentUserId={session.user.id} />
      ) : activeModule === 'Iglesias' ? (
        <section className="work-section">
          <button className="back-button" type="button" onClick={() => setActiveModule('')}>← Volver a módulos</button>
          <div className="section-heading">
            <div><p className="eyebrow">CATÁLOGO GENERAL</p><h2>Iglesias</h2><p className="work-intro">Consulta los inscritos por año y administra los responsables de cada iglesia.</p></div>
            <span className="module-count">{churches.length} registradas</span>
          </div>

          <label className="church-search-label">Buscar iglesia
            <input className="visitor-search" value={churchSearch} onChange={event => setChurchSearch(event.target.value)} placeholder="Escribe el nombre de una iglesia…" />
          </label>
          <div className="church-list">
            {churchesLoading ? <p className="empty-state">Cargando iglesias…</p> : churches.filter(church => church.nombre.toLowerCase().includes(churchSearch.trim().toLowerCase())).length === 0 ? (
              <div className="empty-state"><strong>{churches.length ? 'No se encontraron iglesias.' : 'Aún no hay iglesias registradas.'}</strong></div>
            ) : (
              churches.filter(church => church.nombre.toLowerCase().includes(churchSearch.trim().toLowerCase())).map(church => (
                <article className="church-row church-management-row" key={church.id}>
                  <div className="church-management-main">
                    {profile?.rol === 'coordinacion_general' && churchEditId === church.id ? (
                      <div className="church-form-row">
                        <input aria-label="Nombre de la iglesia" value={churchEditName} onChange={event=>setChurchEditName(event.target.value)} maxLength={120} />
                        <button className="text-button" type="button" onClick={()=>handleRenameChurch(church)} disabled={savingChurch || !churchEditName.trim()}>Guardar</button>
                        <button className="text-button" type="button" onClick={()=>setChurchEditId('')}>Cancelar</button>
                      </div>
                    ) : (
                      <div className="church-title-line"><strong>{church.nombre}</strong>{profile?.rol === 'coordinacion_general' && <button className="text-button" type="button" onClick={()=>{setChurchEditId(church.id);setChurchEditName(church.nombre);}}>Editar nombre</button>}</div>
                    )}
                    <span className="church-participant-count">{church.participantes} inscritos en el año seleccionado</span>
                    <div className="church-responsibles">
                      <strong>Responsables</strong>
                      {(church.responsables || []).map(person => (
                        <div className="church-responsible-row" key={person.id}>
                          <span>{person.nombre}{person.telefono ? ' · '+person.telefono : ''}</span>
                          {profile?.rol === 'coordinacion_general' && <button className="text-button" type="button" onClick={()=>handleRemoveResponsible(person)} disabled={savingChurch}>Quitar</button>}
                        </div>
                      ))}
                      {!church.responsables?.length && <small>Aún no hay responsables registrados.</small>}
                      {profile?.rol === 'coordinacion_general' && <div className="church-responsible-form">
                        <input aria-label={'Nombre del responsable de '+church.nombre} placeholder="Nombre del responsable" value={responsibleDrafts[church.id] || ''} onChange={event=>setResponsibleDrafts(current=>({...current,[church.id]:event.target.value}))} />
                        <input aria-label="Teléfono del responsable" placeholder="Teléfono (opcional)" value={responsiblePhoneDrafts[church.id] || ''} onChange={event=>setResponsiblePhoneDrafts(current=>({...current,[church.id]:event.target.value}))} />
                        <button className="primary-button" type="button" onClick={()=>handleAddResponsible(church)} disabled={savingChurch || !(responsibleDrafts[church.id] || '').trim()}>Agregar responsable</button>
                      </div>}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
          {churchError && <p className="auth-error" role="alert">{churchError}</p>}
          {profile?.rol === 'coordinacion_general' && <form className="church-form" onSubmit={handleAddChurch}>
            <label htmlFor="church-name">Registrar una iglesia nueva</label>
            <div className="church-form-row">
              <input id="church-name" value={churchName} onChange={(event) => setChurchName(event.target.value)} placeholder="Nombre de la iglesia" maxLength={120} required />
              <button className="primary-button" type="submit" disabled={savingChurch || !churchName.trim()}>{savingChurch ? 'Guardando…' : 'Registrar iglesia'}</button>
            </div>
          </form>}
        </section>

      ) : activeModule === 'Finanzas' ? (
        <section className="work-section">
          <button className="back-button" type="button" onClick={() => setActiveModule('')}>← Volver a módulos</button>
          <div className="section-heading">
            <div><p className="eyebrow">ADMINISTRACIÓN FINANCIERA</p><h2>Finanzas</h2><p className="work-intro">Control de inscripciones, abonos, ofrendas e ingresos y gastos de la Escuela de la Verdad.</p></div>
            <span className="module-count">{financeCycles.find((cycle) => cycle.id === financeCycleId)?.anio || 'Año'}</span>
          </div>
          <div className="finance-toolbar">
            <label htmlFor="finance-cycle">Año</label>
            <select id="finance-cycle" value={financeCycleId} onChange={(event) => { setFinanceCycleId(event.target.value); setGlobalCycleId(event.target.value); }}>
              <option value="">Seleccionar año</option>
              {financeCycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.anio} · {cycle.estado}</option>)}
            </select>
            <button className="text-button" type="button" onClick={loadFinanceData} disabled={financeLoading}>Actualizar datos</button>
          </div>
          <div className="finance-config-toggle">
            <button className="text-button" type="button" onClick={() => setShowFinanceFeeConfig((current) => !current)} aria-expanded={showFinanceFeeConfig}>
              {showFinanceFeeConfig ? 'Cerrar configuración de cuotas' : 'Configurar cuotas'}
            </button>
          </div>
          {showFinanceFeeConfig && (
            <section className="profile-card finance-records">
              <p className="eyebrow">CONFIGURACIÓN DE CUOTAS</p>
              <form className="finance-form" onSubmit={handleSaveGeneralFeeConfig}>
                <label htmlFor="finance-general-fee">Cuota general del año seleccionado (lempiras)</label>
                <input id="finance-general-fee" type="number" min="0.01" step="0.01" value={financeGeneralFeeAmount} onChange={(event) => setFinanceGeneralFeeAmount(event.target.value)} required />
                <p className="field-hint">Esta será la cuota base para Jóvenes y Servidores. Los descuentos, becas y la cuota reducida de Entrenantes se gestionarán individualmente o por categoría.</p>
                <button className="primary-button" type="submit" disabled={financeSavingFeeConfig || !financeCycleId}>{financeSavingFeeConfig ? 'Guardando configuración…' : 'Guardar cuota general'}</button>
              </form>
            </section>
          )}
          {financeError && <p className="auth-error" role="alert">{financeError}</p>}
          {financeLoading ? <p className="empty-state">Cargando información financiera…</p> : (
            <>
              {financeUnassignedStandardCount > 0 && (
                <section className="profile-card finance-records">
                  <p className="eyebrow">ASIGNACIÓN DE CUOTAS</p>
                  <p>Hay {financeUnassignedStandardCount} inscripciones de Jóvenes y Servidores sin cuota asignada. Se aplicará la cuota general configurada de L {Number(financeFeeConfigs.find((item) => item.ciclo_id === financeCycleId)?.monto_general || 0).toLocaleString('es-HN', { minimumFractionDigits: 2 })} a cada una. Los Entrenantes y los ajustes individuales se gestionarán por separado.</p>
                  <button className="primary-button" type="button" onClick={handleAssignStandardFees} disabled={financeAssigningFees || !financeFeeConfigs.some((item) => item.ciclo_id === financeCycleId && Number.isFinite(Number(item.monto_general)) && Number(item.monto_general) > 0)}>{financeAssigningFees ? 'Asignando cuotas…' : 'Asignar cuotas generales'}</button>
                  {!financeFeeConfigs.some((item) => item.ciclo_id === financeCycleId && Number.isFinite(Number(item.monto_general)) && Number(item.monto_general) > 0) && <p className="field-hint">Primero debe configurarse una cuota general válida para este año.</p>}
                </section>
              )}
              <div className="finance-summary-grid">
                <article className="finance-summary-card"><span>Cuotas registradas</span><strong>L {financeTotalFees.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Abonos recibidos</span><strong>L {financeTotalPaid.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Saldo pendiente de cuotas</span><strong>L {financeBalance.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Ofrendas e ingresos</span><strong>L {financeIncome.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Gastos registrados</span><strong>L {financeExpenses.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Saldo en efectivo</span><strong>L {financeCashBalance.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Saldo en banco</span><strong>L {financeBankBalance.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                <article className="finance-summary-card"><span>Total disponible</span><strong>L {financeAvailableBalance.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
              </div>
              {financeOtherMethodNet !== 0 && <p className="field-hint">Hay L {financeOtherMethodNet.toLocaleString('es-HN', { minimumFractionDigits: 2 })} netos registrados con método «Otro». No se suman al efectivo ni al banco para no asignarlos a una cuenta incorrecta.</p>}
<section className="profile-card finance-records">
                <p className="eyebrow">REPORTES DE CUOTAS</p>
                <p className="field-hint">Consulta por separado las cuotas pagadas y las que todavía tienen saldo. Las cuotas asignadas en L 0 no se incluyen como pendientes.</p>
                {!financeFeeReport ? (
                  <div className="report-picker-buttons">
                    <button className="report-picker-button" type="button" onClick={() => setFinanceFeeReport('paid')}>
                      <strong>Cuotas pagadas</strong><span>Participantes que ya cancelaron su cuota.</span>
                    </button>
                    <button className="report-picker-button" type="button" onClick={() => setFinanceFeeReport('pending')}>
                      <strong>Cuotas pendientes</strong><span>Cuotas sin pagar o con abonos parciales y saldo restante.</span>
                    </button>
                  </div>
                ) : (
                  <div id="finance-fee-report">
                    <div className="report-selected-bar">
                      <strong>{financeFeeReport === 'paid' ? 'Cuotas pagadas' : 'Cuotas pendientes'}</strong>
                      <div className="report-selected-actions">
                        <button className="text-button" type="button" onClick={() => setFinanceFeeReport('')}>← Volver a reportes</button>
                        <button className="primary-button" type="button" onClick={() => printFinanceFeeReport(financeFeeReport)}>Imprimir</button>
                      </div>
                    </div>
                    <div className="participant-fields">
                      <div className="participant-field">
                        <label htmlFor="finance-report-locality">Iglesia / localidad</label>
                        <select id="finance-report-locality" value={financeReportLocalityId} onChange={(event) => setFinanceReportLocalityId(event.target.value)}>
                          <option value="">Todas las localidades</option>
                          {financeLocalities.map((locality) => <option key={locality.id} value={locality.id}>{locality.nombre}</option>)}
                        </select>
                      </div>
                      <div className="participant-field">
                        <label htmlFor="finance-report-sex">Sexo</label>
                        <select id="finance-report-sex" value={financeReportSex} onChange={(event) => setFinanceReportSex(event.target.value)}>
                          <option value="">Hermanas y hermanos</option><option value="F">Hermanas</option><option value="M">Hermanos</option>
                        </select>
                      </div>
                    </div>
                    <div className="finance-summary-grid">
                      <article className="finance-summary-card"><span>Personas</span><strong>{(financeFeeReport === 'paid' ? financePaidReportRows : financePendingReportRows).length}</strong></article>
                      <article className="finance-summary-card"><span>Cuotas asignadas</span><strong>{financeFormatMoney((financeFeeReport === 'paid' ? financePaidReportRows : financePendingReportRows).reduce((sum, row) => sum + row.asignado, 0))}</strong></article>
                      <article className="finance-summary-card"><span>Abonado</span><strong>{financeFormatMoney((financeFeeReport === 'paid' ? financePaidReportRows : financePendingReportRows).reduce((sum, row) => sum + row.pagado, 0))}</strong></article>
                      {financeFeeReport === 'pending' && <article className="finance-summary-card"><span>Por cobrar</span><strong>{financeFormatMoney(financePendingReportRows.reduce((sum, row) => sum + row.pendiente, 0))}</strong></article>}
                    </div>
                    {(() => {
                      const rows = financeFeeReport === 'paid' ? financePaidReportRows : financePendingReportRows;
                      return rows.length === 0 ? <p className="empty-state">No hay cuotas {financeFeeReport === 'paid' ? 'pagadas' : 'pendientes'} para los filtros seleccionados.</p> : (
                        <div className="finance-records">
                          {rows.map((fee) => <article className="finance-record-row" key={fee.id}>
                            <div><strong>{fee.enrollment?.participante || 'Participante'}</strong><span>{fee.enrollment?.localidad || 'Sin localidad'} · {fee.enrollment?.sexo === 'F' ? 'Hermana' : fee.enrollment?.sexo === 'M' ? 'Hermano' : 'Sexo no indicado'}</span></div>
                            <div><strong>{financeFormatMoney(fee.asignado)}</strong><span>Abonado: {financeFormatMoney(fee.pagado)}{fee.pendiente > 0 ? (fee.pagado > 0 ? ' · Abonada · Falta: ' : ' · Pendiente de pago · Falta: ') + financeFormatMoney(fee.pendiente) : ' · Cuota pagada'}</span></div>
                          </article>)}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </section>
              <div className="finance-columns">
                <section className="profile-card">
                  <p className="eyebrow">REGISTRAR MOVIMIENTO</p>
                  <form className="finance-form" onSubmit={financeMovementType === 'cuota' ? handleFinancePayment : handleFinanceMovement}>
                    <label htmlFor="finance-type">Tipo de movimiento</label>
                    <select id="finance-type" value={financeMovementType} onChange={(event) => setFinanceMovementType(event.target.value)}>
                      <option value="cuota">Cuota de inscripción</option>
                      <option value="ofrenda">Ofrenda</option>
                      <option value="otro_ingreso">Otro ingreso</option>
                      <option value="gasto">Gasto</option>
                    </select>
                    {financeMovementType === 'cuota' ? (
                      <>
                        <label htmlFor="finance-locality">Localidad / iglesia *</label>
                        <select id="finance-locality" value={financeLocalityId} onChange={(event) => { setFinanceLocalityId(event.target.value); setFinancePaymentQuota(''); }} required>
                          <option value="">Seleccionar localidad</option>
                          {financeLocalities.map((locality) => <option key={locality.id} value={locality.id}>{locality.nombre}</option>)}
                        </select>
                        <label htmlFor="finance-quota">Participantes pendientes de pago *</label>
                        <select id="finance-quota" value={financePaymentQuota} onChange={(event) => setFinancePaymentQuota(event.target.value)} required disabled={!financeLocalityId}>
                          <option value="">{financeLocalityId ? 'Seleccionar participante pendiente' : 'Primero selecciona una localidad'}</option>
                          {financePendingFees.map((fee) => <option key={fee.id} value={fee.id}>{fee.enrollment?.participante || 'Participante'} · Saldo L {(Number(fee.monto_final || 0) - (financePaidByQuota.get(fee.id) || 0)).toLocaleString('es-HN', { minimumFractionDigits: 2 })}</option>)}
                        </select>
                        {financeLocalityId && financePendingFees.length === 0 && <p className="field-hint">No hay participantes con cuotas pendientes en esta localidad para el año seleccionado.</p>}
                        <label htmlFor="finance-payment-amount">Monto del pago / abono en lempiras *</label>
                        <input id="finance-payment-amount" type="number" min="0.01" step="0.01" value={financePaymentAmount} onChange={(event) => setFinancePaymentAmount(event.target.value)} required />
                        <label htmlFor="finance-payment-mora">Mora (L)</label>
                        <input id="finance-payment-mora" type="number" min="0" step="0.01" value={financePaymentMora} onChange={(event) => setFinancePaymentMora(event.target.value)} />
                        <label htmlFor="finance-payment-date">Fecha de pago *</label>
                        <input id="finance-payment-date" type="date" value={financePaymentDate} onChange={(event) => setFinancePaymentDate(event.target.value)} required />
                        <label htmlFor="finance-payment-method">Método</label>
                        <select id="finance-payment-method" value={financePaymentMethod} onChange={(event) => setFinancePaymentMethod(event.target.value)}><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="otro">Otro</option></select>
                        <label htmlFor="finance-payment-reference">Referencia / comprobante</label>
                        <input id="finance-payment-reference" value={financePaymentReference} onChange={(event) => setFinancePaymentReference(event.target.value)} />
                        <button className="primary-button" type="submit" disabled={financeSaving || !financePaymentQuota || Number(financePaymentAmount) <= 0}>{financeSaving ? 'Guardando…' : 'Registrar pago de cuota'}</button>
                        {financeFees.length === 0 && <p className="field-hint">Todavía no hay cuotas creadas para este año. Primero deben asignarse las cuotas a los participantes.</p>}
                      </>
                    ) : (
                      <>
                        <label htmlFor="finance-concept">Concepto *</label>
                        <input id="finance-concept" value={financeConcept} onChange={(event) => setFinanceConcept(event.target.value)} placeholder={financeMovementType === 'gasto' ? 'Ej. Alimentación, transporte…' : 'Descripción del ingreso'} required />
                        <label htmlFor="finance-amount">Monto en lempiras *</label>
                        <input id="finance-amount" type="number" min="0.01" step="0.01" value={financeAmount} onChange={(event) => setFinanceAmount(event.target.value)} required />
                        <label htmlFor="finance-date">Fecha *</label>
                        <input id="finance-date" type="date" value={financeDate} onChange={(event) => setFinanceDate(event.target.value)} required />
                        <label htmlFor="finance-method">Método</label>
                        <select id="finance-method" value={financeMethod} onChange={(event) => setFinanceMethod(event.target.value)}><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="otro">Otro</option></select>
                        <label htmlFor="finance-reference">Referencia / comprobante</label>
                        <input id="finance-reference" value={financeReference} onChange={(event) => setFinanceReference(event.target.value)} />
                        <label htmlFor="finance-notes">Observaciones</label>
                        <textarea id="finance-notes" rows="2" value={financeNotes} onChange={(event) => setFinanceNotes(event.target.value)} />
                        <button className="primary-button" type="submit" disabled={financeSaving || !financeCycleId || !financeConcept.trim() || Number(financeAmount) <= 0}>{financeSaving ? 'Guardando…' : 'Guardar movimiento'}</button>
                      </>
                    )}
                  </form>
                </section>
              </div>
              <div className="finance-columns">
                <section className="profile-card finance-records">
                  <p className="eyebrow">INGRESOS</p>
                  <p className="field-hint">Ofrendas y otros ingresos registrados.</p>
                  {financeCycleMovements.filter((item) => item.tipo !== 'gasto').length === 0 ? <p className="empty-state">Aún no hay ingresos registrados.</p> : financeCycleMovements.filter((item) => item.tipo !== 'gasto').map((item) => (
                    <article className="finance-record-row" key={item.id}><div><strong>{item.concepto}</strong><span>{new Date(item.fecha + 'T00:00:00').toLocaleDateString('es-HN')} · {item.tipo === 'ofrenda' ? 'Ofrenda' : 'Otro ingreso'} · {item.metodo || 'Método no indicado'}</span>{item.referencia && <small>Referencia: {item.referencia}</small>}</div><strong className="finance-income">+ L {Number(item.monto).toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                  ))}
                </section>
                <section className="profile-card finance-records">
                  <p className="eyebrow">EGRESOS</p>
                  <p className="field-hint">Gastos registrados durante el año.</p>
                  {financeCycleMovements.filter((item) => item.tipo === 'gasto').length === 0 ? <p className="empty-state">Aún no hay egresos registrados.</p> : financeCycleMovements.filter((item) => item.tipo === 'gasto').map((item) => (
                    <article className="finance-record-row" key={item.id}><div><strong>{item.concepto}</strong><span>{new Date(item.fecha + 'T00:00:00').toLocaleDateString('es-HN')} · {item.metodo || 'Método no indicado'}</span>{item.referencia && <small>Referencia: {item.referencia}</small>}</div><strong className="finance-expense">− L {Number(item.monto).toLocaleString('es-HN', { minimumFractionDigits: 2 })}</strong></article>
                  ))}
                </section>
              </div>
              <section className="profile-card finance-records">
                <p className="eyebrow">CUOTAS Y SALDOS</p>
                <div className="finance-form">
                  <label htmlFor="finance-balances-locality">Filtrar por localidad</label>
                  <select id="finance-balances-locality" value={financeBalancesLocalityId} onChange={(event) => setFinanceBalancesLocalityId(event.target.value)}>
                    <option value="">Todas las localidades</option>
                    {financeLocalities.map((locality) => <option key={locality.id} value={locality.id}>{locality.nombre}</option>)}
                  </select>
                </div>
                {financeFilteredCycleFees.length === 0 ? <p className="empty-state">{financeBalancesLocalityId ? 'No hay cuotas asignadas en esta localidad para el año seleccionado.' : 'No hay cuotas asignadas en este año.'}</p> : financeFilteredCycleFees.map((fee) => {
                  const paid = financePaidByQuota.get(fee.id) || 0;
                  const balance = Number(fee.monto_final || 0) - paid;
                  const assigned = Number(fee.monto_final || 0);
                  const status = assigned <= 0 ? 'Sin cuota asignada' : balance <= 0 ? 'Cuota pagada' : paid > 0 ? `Abonada · Saldo L ${balance.toLocaleString('es-HN', { minimumFractionDigits: 2 })}` : `Pendiente de pago · L ${balance.toLocaleString('es-HN', { minimumFractionDigits: 2 })}`;
                  return <article className="finance-record-row" key={fee.id}><div><strong>{fee.enrollment?.participante || 'Participante'}</strong><span>Cuota: L {assigned.toLocaleString('es-HN', { minimumFractionDigits: 2 })} · Abonado: L {paid.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</span></div><strong>{status}</strong></article>;
                })}
              </section>
              
            </>
           )}
        </section>
      ) : activeModule === 'Reportes' ? (
        <section className="work-section">
          <button className="back-button" type="button" onClick={() => setActiveModule('')}>← Volver a módulos</button>
          <div className="section-heading"><div><p className="eyebrow">CONSULTAS Y RESÚMENES</p><h2>Reportes</h2><p className="work-intro">Consulta la participación, distribución por localidad, nivel y grupos del año.</p></div><span className="module-count">{reportCycle?.anio || 'Año'}</span></div>
          <div className="report-picker">
            <p className="report-picker-label">Selecciona el reporte que deseas consultar</p>
            {!selectedReport ? (
              <div className="report-picker-buttons">
                {[
                  ...(['coordinacion_general', 'consulta'].includes(profile?.rol) ? [
                    { id: 'participantes', label: 'Participantes', detail: 'Listado y filtros de inscritos' },
                    { id: 'iglesias', label: 'Iglesias por localidad', detail: 'Distribución de participantes' },
                    { id: 'niveles', label: 'Niveles', detail: 'Inscripciones e integrantes por nivel' },
                    { id: 'grupos', label: 'Grupos de estudio', detail: 'Integrantes por nivel y grupo' },
                    { id: 'cabanas', label: 'Cabañas', detail: 'Personas, grupos y habitaciones asignadas' },
                    { id: 'dietas', label: 'Dietas y restricciones', detail: 'Información para cocina' },
                    { id: 'asiste_como', label: 'Asiste como', detail: 'Distribución por tipo de participante' },
                    { id: 'sexo', label: 'Sexo', detail: 'Distribución general de participantes' },
                    { id: 'jovenes_libro_sexo', label: 'Jóvenes por libro y sexo', detail: 'Hermanas y hermanos en cada libro' },
                    { id: 'servidores_sexo', label: 'Servidores por sexo', detail: 'Hermanas y hermanos servidores' },
                    { id: 'jovenes_libro_localidad', label: 'Jóvenes por libro y localidad', detail: 'Distribución de jóvenes por iglesia y libro' },
                    { id: 'libros_necesarios', label: 'Libros necesarios por nivel', detail: 'Personas que indicaron que necesitan libro en cada nivel' }
                  ] : []),
                  ...(profile?.rol !== 'consulta' ? [{ id: 'finanzas', label: 'Finanzas', detail: 'Cuotas, pagos y saldos' }] : [])
                ].map((item) => (
                  <button key={item.id} type="button" className="report-picker-button" aria-pressed="false" onClick={() => { setSelectedReport(item.id); setReportBreakdown({ type: '', id: '' }); }}>
                    <strong>{item.label}</strong><span>{item.detail}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="report-selected-bar">
                <strong>{({ participantes: 'Participantes', iglesias: 'Iglesias por localidad', niveles: 'Niveles', grupos: 'Grupos de estudio', cabanas: 'Cabañas', dietas: 'Dietas y restricciones', asiste_como: 'Asiste como', sexo: 'Sexo', jovenes_libro_sexo: 'Jóvenes por libro y sexo', servidores_sexo: 'Servidores por sexo', jovenes_libro_localidad: 'Jóvenes por libro y localidad', libros_necesarios: 'Libros necesarios por nivel', finanzas: 'Finanzas' })[selectedReport]}</strong>
                <div className="report-selected-actions">
                  <button className="text-button" type="button" onClick={() => { setSelectedReport(''); setReportBreakdown({ type: '', id: '' }); }}>← Volver a reportes</button>
                  <button className="primary-button" type="button" onClick={() => openReportPreview('report-selected-print', ({ participantes: 'Participantes', iglesias: 'Iglesias por localidad', niveles: 'Niveles', grupos: 'Grupos de estudio', cabanas: 'Cabañas', dietas: 'Dietas y restricciones', asiste_como: 'Asiste como', sexo: 'Sexo', jovenes_libro_sexo: 'Jóvenes por libro y sexo', servidores_sexo: 'Servidores por sexo', jovenes_libro_localidad: 'Jóvenes por libro y localidad', libros_necesarios: 'Libros necesarios por nivel', finanzas: 'Finanzas' })[selectedReport], true)} disabled={reportLoading || !reportCycleId}>Imprimir</button>
                </div>
              </div>
            )}
          </div>
          {!selectedReport && <p className="empty-state">Selecciona uno de los reportes para visualizar únicamente ese reporte.</p>}
          <div id="report-selected-print">
          {selectedReport === 'cabanas' && ['coordinacion_general', 'consulta'].includes(profile?.rol) && reportCycleId && (
            <section id="report-cabanas" className="profile-card finance-records report-print-area">
              <div className="report-breakdown-heading">
                <div><p className="eyebrow">DISTRIBUCIÓN DE ALOJAMIENTO · {reportCycle?.anio} · {reportCabanaSections.length} cabañas</p><p className="field-hint">Asignaciones por cabaña y habitación. Se incluyen grupos completos, participantes y niños acompañantes.</p></div>
                {reportPreviewButtons('report-cabanas', 'Reporte de cabañas')}
              </div>
              {reportCabanaSections.length === 0 ? <p className="empty-state">No hay cabañas registradas para este año.</p> : reportCabanaSections.map(({ cabana, rows, roomSections, occupied }) => (
                <section className="report-cabana-block" key={cabana.id}>
                  <div className="report-breakdown-heading">
                    <div><strong>{cabana.nombre}</strong><p className="field-hint">Ocupación: {occupied}{cabana.capacidad ? ` / ${cabana.capacidad}` : ''} · {rows.length} asignaciones</p></div>
                  </div>
                  {roomSections.length === 0 ? <p className="empty-state">Sin personas ni grupos asignados.</p> : roomSections.map((roomSection) => (
                    <section className="report-cabana-room" key={roomSection.key}>
                      <h4>{roomSection.label}</h4>
                      <div className="report-table-scroll" tabIndex="0" aria-label={`${roomSection.label} de ${cabana.nombre}`}>
                        <table className="report-data-table">
                          <thead><tr><th>Grupo / Persona</th><th>Detalle</th></tr></thead>
                          <tbody>{roomSection.rows.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.detail}</td></tr>)}</tbody>
                        </table>
                      </div>
                    </section>
                  ))}
                </section>
              ))}
            </section>
          )}
          {selectedReport === 'participantes' && ['coordinacion_general', 'consulta'].includes(profile?.rol) && reportCycleId && (
            <section id="report-participantes" className="profile-card finance-records report-print-area">
              <div className="report-breakdown-heading"><p className="eyebrow">LISTADO DE INSCRITOS</p>{reportPreviewButtons('report-participantes', 'Listado de participantes')}</div>
              <p className="work-intro">Selecciona uno o varios criterios. El listado y la hoja «Listado filtrado» del Excel mostrarán únicamente las coincidencias.</p>
              <div className="participant-fields">
                <div className="participant-field"><label htmlFor="report-filter-church">Localidad</label>
                  <select id="report-filter-church" value={reportFilterChurch} onChange={(event) => setReportFilterChurch(event.target.value)}>
                    <option value="todos">Todas las localidades</option>
                    {reportChurches.map((church) => <option key={church.id} value={church.id}>{church.nombre}</option>)}
                  </select>
                </div>
                <div className="participant-field"><label htmlFor="report-filter-level">Nivel</label>
                  <select id="report-filter-level" value={reportFilterLevel} onChange={(event) => setReportFilterLevel(event.target.value)}>
                    <option value="todos">Todos los niveles</option>
                    {reportLevels.map((level) => <option key={level.id} value={level.id}>{formatLevelName(level.nombre)}</option>)}
                    <option value="sin-nivel">Sin nivel</option>
                  </select>
                </div>
                <div className="participant-field"><label htmlFor="report-filter-type">Tipo de participante</label>
                  <select id="report-filter-type" value={reportFilterType} onChange={(event) => setReportFilterType(event.target.value)}>
                    <option value="todos">Todos los tipos</option>
                    {['joven', 'servidor', 'entrenante', 'mensajero', 'cocina'].map((type) => <option key={type} value={type}>{type.charAt(0).toUpperCase() + type.slice(1)}</option>)}
                  </select>
                </div>
                <div className="participant-field"><label htmlFor="report-filter-status">Estado de inscripción</label>
                  <select id="report-filter-status" value={reportFilterStatus} onChange={(event) => setReportFilterStatus(event.target.value)}>
                    <option value="todos">Todos los estados</option>
                    {[...new Set(reportCycleEnrollments.map((item) => item.estado).filter(Boolean))].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())}</option>)}
                  </select>
                </div>
              </div>
              <div className="enrollment-selection-heading">
                <strong>{reportFilteredParticipants.length} inscritos encontrados</strong>
                <button className="text-button" type="button" onClick={() => { setReportFilterChurch('todos'); setReportFilterLevel('todos'); setReportFilterType('todos'); setReportFilterStatus('todos'); }}>Limpiar filtros</button>
              </div>
              {reportFilteredParticipants.length === 0 ? <p className="empty-state">No hay inscritos que coincidan con estos filtros.</p> : (
                <div className="finance-records report-filtered-list-scroll">
                  {reportFilteredParticipants.map((person) => {
                    const enrollment = reportEnrollmentByParticipant.get(person.id);
                    return <article className="finance-record-row" key={person.id}>
                      <div><strong>{person.nombre_completo}</strong><span>{reportChurches.find((church) => church.id === person.iglesia_id)?.nombre || 'Sin localidad'} · {formatParticipantType(person.tipo_participante)}</span></div>
                      <div><strong>{reportLevels.find((level) => level.id === enrollment?.nivel_id)?.nombre || 'Sin nivel'}</strong><span>{enrollment?.estado?.replaceAll('_', ' ') || ''}</span></div>
                    </article>;
                  })}
                </div>
              )}
            </section>
          )}
          {selectedReport && <div className="finance-toolbar">
            <label htmlFor="report-cycle">Año</label>
            <select id="report-cycle" value={reportCycleId} onChange={(event) => { setReportCycleId(event.target.value); setGlobalCycleId(event.target.value); }}><option value="">Seleccionar año</option>{reportCycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.anio} · {cycle.estado}</option>)}</select>
            <button className="text-button" type="button" onClick={loadReportData} disabled={reportLoading}>Actualizar datos</button>
            {selectedReport === 'participantes' && <button className="text-button report-print-trigger" type="button" onClick={() => window.print()} disabled={reportLoading || !reportCycleId || reportFilteredParticipants.length === 0}>Imprimir listado</button>}
            <button className="primary-button" type="button" onClick={exportReports} disabled={reportLoading || !reportCycleId}>Descargar Excel</button>
          </div>}
          {reportError && <p className="auth-error" role="alert">{reportError}</p>}
          {reportLoading ? <p className="empty-state">Preparando reportes…</p> : selectedReport && !reportCycleId ? <p className="empty-state">Todavía no hay años registrados para consultar.</p> : selectedReport && reportCycleId ? (
            <>
              {selectedReport === 'participantes' && ['coordinacion_general', 'consulta'].includes(profile?.rol) && <>
                <div className="finance-summary-grid">
                  <article className="finance-summary-card"><span>Participantes activos</span><strong>{reportActiveParticipants.length}</strong></article>
                  <article className="finance-summary-card"><span>Inscripciones del año</span><strong>{reportCycleEnrollments.length}</strong></article>
                  <article className="finance-summary-card"><span>Localidades participantes</span><strong>{reportLocalitySummary.length}</strong></article>
                  <article className="finance-summary-card"><span>Niveles con inscritos</span><strong>{reportLevelSummary.length}</strong></article>
                </div>
                </>}
                {selectedReport === 'iglesias' && <section id="report-iglesias" className="profile-card finance-records">
                  <div className="report-breakdown-heading"><p className="eyebrow">PARTICIPANTES POR LOCALIDAD</p>{reportPreviewButtons('report-iglesias', 'Participantes por localidad')}</div>
                  <p className="field-hint">Selecciona una localidad para ver sus integrantes inscritos.</p>
                  <div className="report-summary-scroll">
                    {reportLocalitySummary.length === 0 ? <p className="empty-state">No hay participantes o inscripciones para mostrar.</p> : reportLocalitySummary.map((item) => {
                      const church = reportChurches.find((entry) => entry.nombre === item.localidad);
                      const selected = reportBreakdown.type === 'localidad' && reportBreakdown.id === church?.id;
                      return <button className={`report-summary-row ${selected ? 'selected' : ''}`} type="button" key={item.localidad} onClick={() => setReportBreakdown(selected ? { type: '', id: '' } : { type: 'localidad', id: church?.id || '' })}>
                        <span><strong>{item.localidad}</strong><small>{item.participantes} participantes activos · {item.inscritos} inscritos en {reportCycle?.anio}</small></span><strong>{item.inscritos} inscritos</strong>
                      </button>;
                    })}
                  </div>
                  {reportBreakdown.type === 'localidad' && (
                    <section className="profile-card finance-records report-breakdown-card">
                      <div className="report-breakdown-heading">
                        <div><p className="eyebrow">INTEGRANTES DE LA LOCALIDAD</p><h3>{reportBreakdownChurch?.nombre}</h3><p className="field-hint">{reportBreakdownRows.length} inscritos · Año {reportCycle?.anio}</p></div>
                        <button className="text-button" type="button" onClick={() => setReportBreakdown({ type: '', id: '' })}>Cerrar</button>
                      </div>
                      {reportBreakdownRows.length === 0 ? <p className="empty-state">No hay integrantes inscritos en esta selección.</p> : (
                        <div className="report-table-scroll" tabIndex="0" aria-label="Listado desplazable de integrantes">
                          <table className="report-data-table"><thead><tr><th>Nombre completo</th><th>Nivel</th><th>Asiste como</th><th>Estado</th></tr></thead><tbody>
                            {reportBreakdownRows.map((person) => <tr key={person.id}><td>{person.nombre_completo}</td><td>{reportLevels.find((level) => level.id === person.enrollment.nivel_id)?.nombre || 'Sin nivel'}</td><td>{formatParticipantType(person.tipo_participante)}</td><td>{person.enrollment.estado?.replaceAll('_', ' ') || '—'}</td></tr>)}
                          </tbody></table>
                        </div>
                      )}
                    </section>
                  )}
                </section>}
                {selectedReport === 'niveles' && <section id="report-niveles" className="profile-card finance-records">
                  <div className="report-breakdown-heading"><p className="eyebrow">INSCRIPCIONES POR NIVEL</p>{reportPreviewButtons('report-niveles', 'Inscripciones por nivel')}</div>
                  <p className="field-hint">Selecciona un nivel para consultar sus integrantes, agrupados por localidad.</p>
                  <div className="report-summary-scroll">
                    {reportLevelSummary.length === 0 ? <p className="empty-state">No hay niveles con inscripciones en este año.</p> : reportLevelSummary.map((item) => {
                      const level = reportLevels.find((entry) => entry.nombre === item.nivel);
                      const selected = reportBreakdown.type === 'nivel' && reportBreakdown.id === level?.id;
                      return <button className={`report-summary-row ${selected ? 'selected' : ''}`} type="button" key={item.nivel} onClick={() => setReportBreakdown(selected ? { type: '', id: '' } : { type: 'nivel', id: level?.id || '' })}>
                        <span><strong>{item.nivel}</strong><small>Participantes inscritos</small></span><strong>{item.cantidad}</strong>
                      </button>;
                    })}
                  </div>
                  {reportBreakdown.type === 'nivel' && (
                    <section className="profile-card finance-records report-breakdown-card">
                      <div className="report-breakdown-heading">
                        <div><p className="eyebrow">INTEGRANTES DEL NIVEL</p><h3>{reportBreakdownLevel?.nombre}</h3><p className="field-hint">{reportBreakdownRows.length} inscritos · Año {reportCycle?.anio}</p></div>
                        <button className="text-button" type="button" onClick={() => setReportBreakdown({ type: '', id: '' })}>Cerrar</button>
                      </div>
                      {reportBreakdownRows.length === 0 ? <p className="empty-state">No hay integrantes inscritos en esta selección.</p> : (
                        <div className="report-table-scroll" tabIndex="0" aria-label="Listado desplazable de integrantes">
                          {reportBreakdownGroups.map((group) => (
                            <div className="report-breakdown-group" key={group.id}>
                              <h4>{group.nombre} <span>{group.people.length}</span></h4>
                              <div className="report-table-inner">
                                <table className="report-data-table"><thead><tr><th>Nombre completo</th><th>Localidad</th><th>Asiste como</th><th>Estado</th></tr></thead><tbody>
                                  {group.people.map((person) => <tr key={person.id}><td>{person.nombre_completo}</td><td>{group.nombre}</td><td>{formatParticipantType(person.tipo_participante)}</td><td>{person.enrollment.estado?.replaceAll('_', ' ') || '—'}</td></tr>)}
                                </tbody></table>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </section>}
                {selectedReport === 'grupos' && <section id="report-grupos" className="profile-card finance-records groups-print-area">
                  <div className="report-breakdown-heading">
                    <div><p className="eyebrow">GRUPOS DE ESTUDIO · {reportCycle?.anio}</p><p className="field-hint">{reportCycleStudyGroups.filter(g=>(g.grupo_estudio_integrantes||[]).length>0).length} grupos · {reportCycleStudyGroups.reduce((sum,g)=>sum+(g.grupo_estudio_integrantes||[]).length,0)} integrantes</p></div>
                    <div className="report-preview-actions">
                      <button className="text-button" type="button" onClick={() => openReportPreview('report-grupos', 'Grupos de estudio', false)}>Vista previa</button>
                      <button className="text-button" type="button" onClick={() => openReportPreview('report-grupos', 'Grupos de estudio', true)}>Exportar PDF</button>
                      <button className="text-button" type="button" onClick={openStudyGroupDeliveryPreview}>Listado para servidores</button>
                    </div>
                  </div>
                  {!reportCycleStudyGroups.length ? <p className="empty-state">No hay grupos registrados para este año.</p> : (() => {
                    const pairedGroups = new Map();
                    reportCycleStudyGroups.forEach((group) => {
                      const groupNumber = group.numero ?? group.nombre;
                      const key = `${group.nivel_numero}-${groupNumber}`;
                      if (!pairedGroups.has(key)) pairedGroups.set(key, { key, nivelNumero: group.nivel_numero, nivelNombre: group.nivel_nombre, numero: groupNumber, F: null, M: null });
                      pairedGroups.get(key)[group.sexo === 'F' ? 'F' : 'M'] = group;
                    });
                    return <div className="study-groups-report-pairs">
                      {[...pairedGroups.values()].filter(pair => ['F','M'].some(sex => (pair[sex]?.grupo_estudio_integrantes||[]).length>0)).sort((a,b) => Number(a.nivelNumero)-Number(b.nivelNumero) || Number(a.numero)-Number(b.numero)).map((pair) => (
                        <article className="study-groups-report-pair" key={pair.key}>
                          <h3 className="study-groups-report-pair-title">Nivel {pair.nivelNumero} · {formatLevelName(pair.nivelNombre)} · Grupo {pair.numero}</h3>
                          <div className="study-groups-report-columns">
                            {['F', 'M'].map((sex) => {
                              const group = pair[sex];
                              const members = [...(group?.grupo_estudio_integrantes || [])].sort((a,b) => {
                                const aServer = ['servidor','entrenante'].includes(a.tipo_integrante) ? 0 : 1;
                                const bServer = ['servidor','entrenante'].includes(b.tipo_integrante) ? 0 : 1;
                                return aServer-bServer || (a.nombre_integrante||'').localeCompare(b.nombre_integrante||'','es');
                              });
                              return members.length ? <section className="study-groups-report-item" key={sex}>
                                <div><strong>{sex === 'F' ? 'HERMANAS' : 'HERMANOS'}</strong><span>{group.nombre}{group?.historico ? ' · Histórico' : ''}</span></div>
                                <small>{members.length} integrantes</small>
                                <div className="study-group-member-list">{members.map(member => <div key={member.id}>{member.nombre_integrante} <span>({member.tipo_integrante === 'entrenante' ? 'Entrenante · Servidor' : formatParticipantType(member.tipo_integrante)})</span></div>)}</div>
                              </section> : <div className="study-groups-report-item study-groups-report-item-empty" key={sex} aria-hidden="true"></div>;
                            })}
                          </div>
                        </article>
                      ))}
                    </div>;
                  })()}
                </section>}

                {selectedReport === 'asiste_como' && <section id="report-asiste-como" className="profile-card finance-records">
                  <div className="report-breakdown-heading"><div><p className="eyebrow">DISTRIBUCIÓN POR TIPO DE PARTICIPANTE</p><p className="field-hint">{reportActiveParticipants.length} participantes activos</p></div></div>
                  {reportTypeSummary.length === 0 ? <p className="empty-state">No hay participantes activos para mostrar.</p> : <div className="report-summary-scroll">
                    {reportTypeSummary.map((item) => <article className="finance-record-row" key={item.tipo}><strong>{item.tipo}</strong><strong>{item.cantidad}</strong></article>)}
                  </div>}
                </section>}
                {selectedReport === 'sexo' && <section id="report-sexo" className="profile-card finance-records">
                  <div className="report-breakdown-heading"><div><p className="eyebrow">DISTRIBUCIÓN POR SEXO</p><p className="field-hint">{reportActiveParticipants.length} participantes activos</p></div></div>
                  {reportSexSummary.length === 0 ? <p className="empty-state">No hay participantes activos para mostrar.</p> : <div className="report-summary-scroll">
                    {reportSexSummary.map((item) => <article className="finance-record-row" key={item.sexo}><strong>{item.sexo}</strong><strong>{item.cantidad}</strong></article>)}
                  </div>}
                </section>}
                {selectedReport === 'jovenes_libro_sexo' && <section id="report-jovenes-libro-sexo" className="profile-card finance-records report-print-area">
                  <div className="report-breakdown-heading"><div><p className="eyebrow">JÓVENES POR LIBRO Y SEXO · {reportYouthByBookTotals.total}</p><p className="field-hint">Año {reportCycle?.anio}. Se cuentan jóvenes inscritos con registro activo.</p></div>{reportPreviewButtons('report-jovenes-libro-sexo', 'Jóvenes por libro y sexo')}</div>
                  {reportYouthByBook.length === 0 ? <p className="empty-state">No hay libros configurados para este año.</p> : (
                    <div className="report-table-scroll" tabIndex="0" aria-label="Reporte de jóvenes por libro y sexo">
                      <table className="report-data-table"><thead><tr><th>Libro</th><th>Hermanas</th><th>Hermanos</th><th>Sin dato</th><th>Total</th></tr></thead>
                        <tbody>{reportYouthByBook.map((row) => <tr key={row.nivel}><td>{row.nivel}</td><td>{row.hermanas}</td><td>{row.hermanos}</td><td>{row.sinDato}</td><td><strong>{row.total}</strong></td></tr>)}</tbody>
                        <tfoot><tr><th>Total</th><th>{reportYouthByBookTotals.hermanas}</th><th>{reportYouthByBookTotals.hermanos}</th><th>{reportYouthByBookTotals.sinDato}</th><th>{reportYouthByBookTotals.total}</th></tr></tfoot>
                      </table>
                    </div>
                  )}
                </section>}
                {selectedReport === 'jovenes_libro_localidad' && <section id="report-jovenes-libro-localidad" className="profile-card finance-records report-print-area">
                  <div className="report-breakdown-heading"><div><p className="eyebrow">JÓVENES POR LIBRO Y LOCALIDAD · {reportYouthByLocalityTotals.total}</p><p className="field-hint">Año {reportCycle?.anio}. Solo jóvenes inscritos con registro activo.</p></div>{reportPreviewButtons('report-jovenes-libro-localidad', 'Jóvenes por libro y localidad')}</div>
                  {reportYouthByLocality.length === 0 ? <p className="empty-state">No hay jóvenes inscritos por localidad para este año.</p> : (
                    <div className="report-table-scroll" tabIndex="0" aria-label="Jóvenes por libro y localidad">
                      <table className="report-data-table">
                        <thead><tr><th>Localidad</th>{reportLevels.map((level) => <th key={level.id}>{formatLevelName(level.nombre)}</th>)}<th>Total</th></tr></thead>
                        <tbody>{reportYouthByLocality.map((row) => <tr key={row.localidad}><td>{row.localidad}</td>{row.byBook.map((count, index) => <td key={reportLevels[index].id}>{count}</td>)}<td><strong>{row.total}</strong></td></tr>)}</tbody>
                        <tfoot><tr><th>Total</th>{reportYouthByLocalityTotals.byBook.map((count, index) => <th key={reportLevels[index].id}>{count}</th>)}<th>{reportYouthByLocalityTotals.total}</th></tr></tfoot>
                      </table>
                    </div>
                  )}
                </section>}
                {selectedReport === 'libros_necesarios' && <section id="report-libros-necesarios" className="profile-card finance-records report-print-area">
                  <div className="report-breakdown-heading"><div><p className="eyebrow">LIBROS NECESARIOS POR NIVEL · {reportBooksNeededTotal}</p><p className="field-hint">Año {reportCycle?.anio}. Cuenta jóvenes y entrenantes inscritos según su nivel; no incluye servidores, cocina ni mensajeros.</p></div>{reportPreviewButtons('report-libros-necesarios', 'Libros necesarios por nivel')}</div>
                  <div className="report-summary-scroll">
                    {reportBooksNeededByLevel.map((row) => <article className="finance-record-row" key={row.nivel}><strong>{row.nivel}</strong><strong>{row.cantidad}</strong></article>)}
                    {reportBooksNeededWithoutLevel > 0 && <article className="finance-record-row"><strong>Sin nivel asignado</strong><strong>{reportBooksNeededWithoutLevel}</strong></article>}
                    <article className="finance-record-row"><strong>Total de libros necesarios</strong><strong>{reportBooksNeededTotal}</strong></article>
                  </div>
                </section>}
                {selectedReport === 'servidores_sexo' && <section id="report-servidores-sexo" className="profile-card finance-records report-print-area">
                  <div className="report-breakdown-heading"><div><p className="eyebrow">SERVIDORES POR SEXO · {reportServersTotal}</p><p className="field-hint">Incluye servidores y entrenantes inscritos en el año {reportCycle?.anio}.</p></div>{reportPreviewButtons('report-servidores-sexo', 'Servidores por sexo')}</div>
                  <div className="report-summary-scroll">
                    {reportServersBySex.map((row) => <article className="finance-record-row" key={row.sexo}><strong>{row.sexo}</strong><strong>{row.cantidad}</strong></article>)}
                    <article className="finance-record-row"><strong>Total de servidores</strong><strong>{reportServersTotal}</strong></article>
                  </div>
                </section>}
                {selectedReport === 'dietas' && <section id="report-dietas" className="profile-card finance-records report-print-area dietary-records"><div className="report-breakdown-heading"><p className="eyebrow">REPORTE PARA COCINA · DIETAS Y RESTRICCIONES · {reportSpecialDietParticipants.length}</p>{reportPreviewButtons('report-dietas', 'Reporte de dietas para cocina')}</div>
                  {reportSpecialDietParticipants.length > 0 && <div className="dietary-grid-header" aria-hidden="true"><span></span><span>Participante</span><span>Dieta</span></div>}
                  {reportSpecialDietParticipants.length === 0 ? <p className="empty-state">No hay participantes inscritos en este año con dieta especial registrada.</p> : reportSpecialDietParticipants.map((person, index) => <article className="finance-record-row dietary-record-row" key={person.nombre + person.localidad + index}>
                    <div className="dietary-name"><strong>{person.nombre}</strong></div>
                    <div className="dietary-indication"><span>{person.indicacion}</span></div>
                  </article>)}
                </section>}
                {selectedReport === 'participantes' && <section className="profile-card finance-records"><p className="eyebrow">ESTADO DE INSCRIPCIONES · {reportCycle?.anio}</p>
                  {reportEnrollmentStatusSummary.length === 0 ? <p className="empty-state">No hay inscripciones para mostrar.</p> : reportEnrollmentStatusSummary.map((item) => <article className="finance-record-row" key={item.estado}><strong>{item.estado}</strong><strong>{item.cantidad}</strong></article>)}
                </section>}
              {selectedReport === 'finanzas' && profile?.rol !== 'consulta' && <section id="report-finanzas" className="profile-card finance-records"><div className="report-breakdown-heading"><p className="eyebrow">RESUMEN FINANCIERO · {reportCycle?.anio}</p>{reportPreviewButtons('report-finanzas', 'Resumen financiero')}</div>
                <div className="finance-summary-grid">
                  <article className="finance-summary-card"><span>Cuotas asignadas</span><strong>L {reportTotalFees.toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                  <article className="finance-summary-card"><span>Abonos recibidos</span><strong>L {reportTotalPaid.toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                  <article className="finance-summary-card"><span>Saldo pendiente</span><strong>L {Math.max(0,reportTotalFees-reportTotalPaid).toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                  <article className="finance-summary-card"><span>Ofrendas y otros ingresos</span><strong>L {reportOtherIncome.toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                  <article className="finance-summary-card"><span>Total de ingresos</span><strong>L {reportIncome.toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                  <article className="finance-summary-card"><span>Gastos</span><strong>L {reportExpenses.toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                  <article className="finance-summary-card"><span>Saldo neto</span><strong>L {(reportIncome-reportExpenses).toLocaleString('es-HN', {minimumFractionDigits:2})}</strong></article>
                </div>
              </section>}
            </>
          ) : null}
          </div>
        </section>
      ) : activeModule === 'Inscripciones' ? (
        <section className="work-section">
          <button className="back-button" type="button" onClick={() => setActiveModule('')}>← Volver a módulos</button>
          <div className="section-heading">
            <div><p className="eyebrow">REGISTRO ANUAL</p><h2>Inscripciones</h2><p className="work-intro">Registra a cada participante en el año y el sistema asignará su nivel según su historial.</p></div>
            <span className="module-count">{enrollments.filter((item) => item.ciclo_id === enrollmentCycleId && item.estado !== 'retirado').length} activas</span>
          </div>

          {(() => {
            const activeCycleEnrollments = enrollments.filter((item) =>
              item.ciclo_id === enrollmentCycleId &&
              item.estado !== 'retirado' &&
              item.tipo_participacion !== 'no_asistio'
            );
            const fullTimeCount = activeCycleEnrollments.filter((item) =>
              item.tipo_participacion !== 'medio_tiempo'
            ).length;
            const partTimeCount = activeCycleEnrollments.filter((item) =>
              item.tipo_participacion === 'medio_tiempo'
            ).length;
            return (
              <div className="finance-summary-grid enrollment-participation-summary" aria-label="Resumen de tipo de participación">
                <article className="finance-summary-card"><span>Tiempo completo</span><strong>{fullTimeCount}</strong></article>
                <article className="finance-summary-card"><span>Medio tiempo</span><strong>{partTimeCount}</strong></article>
              </div>
            );
          })()}
          <div className="participant-fields enrollment-list-controls">
            <div className="participant-field">
              <label htmlFor="enrollment-search">Buscar inscripción</label>
              <input id="enrollment-search" type="search" value={enrollmentSearch} onChange={(event) => setEnrollmentSearch(event.target.value)} placeholder="Escribe nombre, apellido, código o iglesia…" />
            </div>
            <div className="participant-field">
              <label>Mostrar</label>
              <div className="group-picker-tabs" role="group" aria-label="Estado de las inscripciones">
                <button type="button" className={showCancelledEnrollments ? 'group-picker-tab' : 'group-picker-tab active'} onClick={() => setShowCancelledEnrollments(false)}>Activas</button>
                <button type="button" className={showCancelledEnrollments ? 'group-picker-tab active' : 'group-picker-tab'} onClick={() => setShowCancelledEnrollments(true)} >Anuladas</button>
              </div>
            </div>
          </div>
          {profile?.rol === 'coordinacion_general' && <div className="enrollment-form-toggle"><button className="primary-button" type="button" onClick={() => setShowEnrollmentForm((current) => !current)}>{showEnrollmentForm ? 'Cerrar inscripción' : '+ Registrar inscripciones'}</button></div>}
          {showEnrollmentForm && profile?.rol === 'coordinacion_general' && <form className="church-form participant-form" onSubmit={handleBulkAddEnrollments}>
            <p className="eyebrow">INSCRIPCIÓN POR IGLESIA</p>
            <div className="participant-fields enrollment-fields">
              <div className="participant-field">
                <label htmlFor="enrollment-cycle">Año *</label>
                <select id="enrollment-cycle" value={enrollmentCycleId} onChange={(event) => { setEnrollmentCycleId(event.target.value); setGlobalCycleId(event.target.value); setSelectedEnrollmentIds([]); setEnrollmentServerLevels({}); setEnrollmentInitialLevels({}); setEnrollmentSupportDays({}); setEnrollmentSupportParticipation({}); }} required>
                  <option value="">Seleccionar año</option>
                  {enrollmentCycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.anio} · {cycle.estado}</option>)}
                </select>
              </div>
              <div className="participant-field">
                <label htmlFor="enrollment-church">Iglesia / localidad *</label>
                <select id="enrollment-church" value={enrollmentChurchId} onChange={(event) => { setEnrollmentChurchId(event.target.value); setSelectedEnrollmentIds([]); setEnrollmentServerLevels({}); setEnrollmentSupportDays({}); setEnrollmentSupportParticipation({}); }} required>
                  <option value="">Seleccionar iglesia</option>
                  {churches.filter((church) => church.activa).map((church) => <option key={church.id} value={church.id}>{church.nombre}</option>)}
                </select>
              </div>
              <div className="participant-field enrollment-level-field">
                <label>Personas por inscribir</label>
                <div className="auto-level-value">{eligibleChurchParticipants.length} disponibles</div>
              </div>
            </div>
            <p className="enrollment-note">Se muestran los participantes activos de la iglesia seleccionada. Quienes ya están inscritos en este año no se pueden volver a seleccionar.</p>
            {enrollmentChurchId && (
              <div className="enrollment-selection">
                <div className="enrollment-selection-heading">
                  <strong>Participantes de esta iglesia</strong>
                  <button className="text-button" type="button" onClick={() => setSelectedEnrollmentIds(allEligibleSelected ? [] : eligibleChurchParticipants.map((participant) => participant.id))} disabled={eligibleChurchParticipants.length === 0}>
                    {allEligibleSelected ? 'Quitar selección' : 'Seleccionar todos'}
                  </button>
                </div>
                {churchParticipants.length === 0 ? (
                  <p className="empty-state">Esta iglesia todavía no tiene participantes activos registrados.</p>
                ) : (
                  <div className="enrollment-choice-list">
                    {churchParticipants.map((participant) => {
                      const alreadyEnrolled = enrolledParticipantIds.has(participant.id);
                      const isSelected = selectedEnrollmentIds.includes(participant.id);
                      const previousEnrollment = getPreviousEnrollment(participant.id, enrollmentCycleId);
                      const type = getEnrollmentType(participant.id, enrollmentCycleId);
                      const recommendedLevel = getRecommendedLevel(participant.id, enrollmentCycleId);
                      return (
                        <div className={`enrollment-choice ${alreadyEnrolled ? 'enrollment-choice-disabled' : ''}`} key={participant.id}>
                          <label className="enrollment-choice-person">
                            <input
                              type="checkbox"
                              checked={alreadyEnrolled ? false : isSelected}
                              disabled={alreadyEnrolled || !enrollmentCycleId}
                              onChange={(event) => setSelectedEnrollmentIds((current) => event.target.checked
                                ? [...current, participant.id]
                                : current.filter((id) => id !== participant.id))}
                            />
                            <span>
                              <strong>{participant.nombre_completo}</strong>
                              <small>{participant.codigo || 'Sin código'} · {alreadyEnrolled ? 'Ya inscrito en este año' : ['mensajero', 'cocina'].includes(type) ? `${type === 'mensajero' ? 'Mensajero' : 'Cocina'} · sin nivel` : previousEnrollment ? (type === 'servidor' ? 'Servidor · nivel a elegir' : type === 'entrenante' ? `Entrenante · corresponde ${recommendedLevel?.nombre || 'nivel pendiente'}` : `Joven · corresponde ${recommendedLevel?.nombre || 'nivel pendiente'}`) : `${({ joven: 'Joven', servidor: 'Servidor', entrenante: 'Entrenante' })[type] || 'Clasificación pendiente'} · confirmar nivel inicial`}</small>
                            </span>
                          </label>
                          {isSelected && ['mensajero', 'cocina'].includes(type) && (
                            <div className="enrollment-support-days">
                              <div className="participant-field enrollment-server-choice">
                                <label htmlFor={`support-participation-${participant.id}`}>Tipo de participación *</label>
                                <select id={`support-participation-${participant.id}`} value={enrollmentSupportParticipation[participant.id] || ''} onChange={(event) => setEnrollmentSupportParticipation((current) => ({ ...current, [participant.id]: event.target.value }))} required>
                                  <option value="">Seleccionar</option>
                                  <option value="tiempo_completo">Tiempo completo</option>
                                  <option value="medio_tiempo">Tiempo parcial</option>
                                </select>
                              </div>
                              <strong>Días de asistencia *</strong>
                              <p className="field-hint">Selecciona las fechas en que asistirá y el horario de cada una.</p>
                              {selectedCycleDates.map((date) => {
                                const dayValue = enrollmentSupportDays[participant.id]?.[date] || '';
                                return (
                                  <div className="enrollment-support-day" key={date}>
                                    <label className="enrollment-support-day-label">
                                      <input type="checkbox" checked={Boolean(dayValue)} onChange={(event) => setEnrollmentSupportDays((current) => {
                                        const next = { ...(current[participant.id] || {}) };
                                        if (event.target.checked) next[date] = 'dia_completo'; else delete next[date];
                                        return { ...current, [participant.id]: next };
                                      })} />
                                      <span>{formatCycleDate(date)}</span>
                                    </label>
                                    {dayValue && (
                                      <select aria-label={`Horario ${formatCycleDate(date)}`} value={dayValue} onChange={(event) => setEnrollmentSupportDays((current) => ({
                                        ...current,
                                        [participant.id]: { ...(current[participant.id] || {}), [date]: event.target.value },
                                      }))}>
                                        <option value="dia_completo">Día completo</option>
                                        <option value="manana">Mañana</option>
                                        <option value="tarde">Tarde</option>
                                      </select>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {isSelected && ['joven', 'servidor', 'entrenante'].includes(type) && (
                            <div className="enrollment-support-days">
                              <div className="participant-field enrollment-server-choice">
                                <label htmlFor={`course-participation-${participant.id}`}>Tipo de participación</label>
                                <select id={`course-participation-${participant.id}`} value={enrollmentSupportParticipation[participant.id] || 'tiempo_completo'} onChange={(event) => setEnrollmentSupportParticipation((current) => ({ ...current, [participant.id]: event.target.value }))}>
                                  <option value="tiempo_completo">Tiempo completo</option>
                                  <option value="medio_tiempo">Medio tiempo</option>
                                </select>
                              </div>
                              {enrollmentSupportParticipation[participant.id] === 'medio_tiempo' && (
                                <>
                                  <strong>Días de asistencia *</strong>
                                  <p className="field-hint">Selecciona los días exactos en que asistirá. Para cada día puedes indicar jornada completa, mañana o tarde.</p>
                                  {selectedCycleDates.map((date) => {
                                    const dayValue = enrollmentSupportDays[participant.id]?.[date] || '';
                                    return (
                                      <div className="enrollment-support-day" key={date}>
                                        <label className="enrollment-support-day-label">
                                          <input type="checkbox" checked={Boolean(dayValue)} onChange={(event) => setEnrollmentSupportDays((current) => {
                                            const next = { ...(current[participant.id] || {}) };
                                            if (event.target.checked) next[date] = 'dia_completo'; else delete next[date];
                                            return { ...current, [participant.id]: next };
                                          })} />
                                          <span>{formatCycleDate(date)}</span>
                                        </label>
                                        {dayValue && (
                                          <select aria-label={`Horario ${formatCycleDate(date)}`} value={dayValue} onChange={(event) => setEnrollmentSupportDays((current) => ({
                                            ...current,
                                            [participant.id]: { ...(current[participant.id] || {}), [date]: event.target.value },
                                          }))}>
                                            <option value="dia_completo">Día completo</option>
                                            <option value="manana">Mañana</option>
                                            <option value="tarde">Tarde</option>
                                          </select>
                                        )}
                                      </div>
                                    );
                                  })}
                                </>
                              )}
                            </div>
                          )}
                          {isSelected && !previousEnrollment && !['mensajero', 'cocina'].includes(type) && (
                            <div className="participant-fields enrollment-fields enrollment-initial-fields">
                              <div className="participant-field enrollment-server-choice">
                                <label htmlFor={`initial-level-${participant.id}`}>Nivel inicial confirmado *</label>
                                <select id={`initial-level-${participant.id}`} value={enrollmentInitialLevels[participant.id] || ''} onChange={(event) => setEnrollmentInitialLevels((current) => ({ ...current, [participant.id]: event.target.value }))} required>
                                  <option value="">Seleccionar nivel</option>
                                  {enrollmentLevels.filter((level) => level.activo).map((level) => <option key={level.id} value={level.id}>{formatLevelName(level.nombre)}</option>)}
                                </select>
                              </div>
                            </div>
                          )}
                          {isSelected && previousEnrollment && type === 'servidor' && (
                            <div className="participant-field enrollment-server-choice">
                              <label htmlFor={`server-level-${participant.id}`}>Nivel del servidor *</label>
                              <select
                                id={`server-level-${participant.id}`}
                                value={enrollmentServerLevels[participant.id] || ''}
                                onChange={(event) => setEnrollmentServerLevels((current) => ({ ...current, [participant.id]: event.target.value }))}
                                required
                              >
                                <option value="">Seleccionar nivel</option>
                                {enrollmentLevels.filter((level) => level.activo).map((level) => <option key={level.id} value={level.id}>{formatLevelName(level.nombre)}</option>)}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            <p className="enrollment-note">La clasificación se toma del expediente de Participantes. En la primera inscripción digital, Coordinación confirma el nivel inicial; después, el sistema recomienda el avance de los jóvenes según su participación y los servidores eligen su nivel cada año.</p>
            <div className="participant-submit enrollment-submit">
              <span className="enrollment-selected-count">{selectedEligibleParticipants.length} seleccionados</span>
              <button className="primary-button" type="submit" disabled={savingEnrollment || enrollmentsLoading || !enrollmentCycleId || !enrollmentChurchId || selectedEligibleParticipants.length === 0 || selectedEligibleParticipants.some((participant) => {
                const type = getEnrollmentType(participant.id, enrollmentCycleId);
                const support = ['mensajero', 'cocina'].includes(type);
                return !type || (!support && !getEnrollmentLevelFor(participant.id, enrollmentCycleId, enrollmentServerLevels[participant.id])) || (support && (!['tiempo_completo', 'medio_tiempo'].includes(enrollmentSupportParticipation[participant.id]) || !selectedCycleDates.some((date) => enrollmentSupportDays[participant.id]?.[date]))) || (!support && enrollmentSupportParticipation[participant.id] === 'medio_tiempo' && !selectedCycleDates.some((date) => enrollmentSupportDays[participant.id]?.[date]));
              })}>
                {savingEnrollment ? 'Guardando…' : 'Confirmar inscripciones'}
              </button>
            </div>
          </form>}

          {enrollmentError && <p className="auth-error" role="alert">{enrollmentError}</p>}
          {profile?.rol === 'coordinacion_general' && enrollmentCycleId && courseCycleEnrollments.length > 0 && (
            <section className="cycle-closure">
              <div className="cycle-closure-heading">
                <div>
                  <p className="eyebrow">CIERRE DE PARTICIPACIÓN</p>
                  <strong>{closingCycleId ? 'Revisar excepciones del año' : 'Cierre grupal del año'}</strong>
                  <p>Jóvenes y servidores se consideran de tiempo completo, excepto quienes marques aquí.</p>
                </div>
                {!closingCycleId && <button className="primary-button" type="button" onClick={startCycleClosure}>Cerrar año</button>}
              </div>
              {closingCycleId && (
                <>
                  <div className="cycle-closure-summary">
                    <span><strong>{courseCycleEnrollments.length - Object.keys(closureExceptions).length}</strong> tiempo completo</span>
                    <span><strong>{Object.keys(closureExceptions).length}</strong> excepciones</span>
                  </div>
                  <div className="cycle-exception-list">
                    {enrollments.filter((item) => item.ciclo_id === closingCycleId && ['joven', 'servidor', 'entrenante'].includes(item.tipo_inscripcion)).map((item) => {
                      const exceptionValue = closureExceptions[item.id] || '';
                      return (
                        <div className="cycle-exception-row" key={item.id}>
                          <div className="cycle-exception-person">
                            <strong>{item.participante}</strong>
                            <small>{item.tipo_inscripcion === 'servidor' ? 'Servidor' : 'Joven'} · {item.iglesia || 'Sin iglesia asignada'}</small>
                          </div>
                          <label className="cycle-exception-toggle">
                            <input
                              type="checkbox"
                              checked={Boolean(exceptionValue)}
                              onChange={(event) => setClosureExceptions((current) => {
                                const next = { ...current };
                                if (event.target.checked) next[item.id] = 'medio_tiempo';
                                else delete next[item.id];
                                return next;
                              })}
                            />
                            <span>Excepción</span>
                          </label>
                          {exceptionValue && (
                            <select
                              aria-label={`Tipo de excepción para ${item.participante}`}
                              value={exceptionValue}
                              onChange={(event) => setClosureExceptions((current) => ({ ...current, [item.id]: event.target.value }))}
                            >
                              <option value="medio_tiempo">Medio tiempo</option>
                              <option value="no_asistio">No asistió</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="cycle-closure-actions">
                    <button className="text-button" type="button" onClick={() => { setClosingCycleId(''); setClosureExceptions({}); }} disabled={savingCycleClosure}>Cancelar</button>
                    <button className="primary-button" type="button" onClick={handleSaveCycleClosure} disabled={savingCycleClosure}>
                      {savingCycleClosure ? 'Guardando cierre…' : 'Confirmar cierre del año'}
                    </button>
                  </div>
                  <p className="enrollment-note">Al confirmar, todas las inscripciones del año quedarán inicialmente como tiempo completo y se aplicarán las excepciones que marcaste. Esto incluye jóvenes y servidores.</p>
                </>
              )}
            </section>
          )}
          <div className="enrollment-list">
            {enrollmentsLoading ? <p className="empty-state">Cargando inscripciones…</p> : enrollments.length === 0 ? (
              <div className="empty-state"><strong>Aún no hay inscripciones registradas.</strong><span>Cuando registres una, aparecerá aquí.</span></div>
            ) : (
              enrollments.filter((enrollment) => enrollment.ciclo_id === enrollmentCycleId
                && (showCancelledEnrollments ? enrollment.estado === 'retirado' : enrollment.estado !== 'retirado')
                && [enrollment.participante, enrollment.codigo, enrollment.iglesia].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(enrollmentSearch.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()))
                .map((enrollment) => (
                <article className="enrollment-row" key={enrollment.id}>
                  <div className="enrollment-main">
                    <strong>{enrollment.participante}</strong>
                    <span>{enrollment.codigo ? `${enrollment.codigo} · ` : ''}{enrollment.iglesia || 'Sin iglesia asignada'}</span>
                    <span>{enrollment.anio ?? 'Año no disponible'} · {({ joven: 'Joven', servidor: 'Servidor', entrenante: 'Entrenante', mensajero: 'Mensajero', cocina: 'Cocina' })[enrollment.tipo_inscripcion] || 'Clasificación pendiente'}{['mensajero', 'cocina'].includes(enrollment.tipo_inscripcion) ? '' : ` · ${enrollment.nivel}`} · {enrollment.estado === 'retirado' ? 'Inscripción anulada' : enrollment.estado === 'inscrito' || !enrollment.estado ? 'Inscrita' : enrollment.estado.replace('_', ' ')} · {enrollment.tipo_participacion === 'tiempo_completo' ? 'Tiempo completo' : enrollment.tipo_participacion === 'medio_tiempo' ? 'Tiempo parcial' : enrollment.tipo_participacion === 'no_asistio' ? 'No asistió' : ''}</span>
                    {enrollment.diasAsistencia?.length > 0 && <small>Días: {enrollment.diasAsistencia.map((day) => `${formatCycleDate(day.fecha)} (${day.jornada === 'manana' ? 'mañana' : day.jornada === 'tarde' ? 'tarde' : 'día completo'})`).join(' · ')}</small>}
                    {enrollment.estado === 'retirado' && <small className="field-hint">Inscripción anulada · {enrollment.observaciones || 'Sin motivo registrado'}</small>}
                  </div>
                  {profile?.rol === 'coordinacion_general' && (enrollment.estado === 'retirado'
                    ? <button className="text-button" type="button" onClick={() => restoreEnrollment(enrollment)} disabled={savingCancellation}>Restaurar inscripción</button>
                    : <button className="text-button" type="button" onClick={() => { setCancellationTarget(enrollment); setCancellationReason(''); setEnrollmentError(''); }} disabled={savingCancellation} >Anular inscripción</button>)}
                </article>
              ))
            )}
            {!enrollmentsLoading && enrollments.filter((enrollment) => enrollment.ciclo_id === enrollmentCycleId
              && (showCancelledEnrollments ? enrollment.estado === 'retirado' : enrollment.estado !== 'retirado')
              && [enrollment.participante, enrollment.codigo, enrollment.iglesia].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(enrollmentSearch.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())).length === 0
              && <p className="empty-state">{showCancelledEnrollments ? 'No hay inscripciones anuladas que coincidan con la búsqueda.' : 'No hay inscripciones activas que coincidan con la búsqueda.'}</p>}
          </div>
          {cancellationTarget && <div className="profile-card enrollment-cancellation-panel" role="dialog" aria-modal="true" aria-labelledby="cancel-enrollment-title">
            <p className="eyebrow">CONFIRMAR RETIRO</p>
            <h3 id="cancel-enrollment-title">Anular inscripción de {cancellationTarget.participante}</h3>
            <p className="work-intro">La persona dejará de aparecer en grupos, cabañas y reportes de este ciclo. Su expediente y su inscripción histórica se conservarán.</p>
            <label htmlFor="cancellation-reason">Motivo (opcional)</label>
            <textarea id="cancellation-reason" rows="2" value={cancellationReason} onChange={(event) => setCancellationReason(event.target.value)} placeholder="Ej. Ya no podrá asistir este año." />
            <div className="profile-edit-actions">
              <button className="text-button" type="button" onClick={() => setCancellationTarget(null)} disabled={savingCancellation}>Volver</button>
              <button className="primary-button" type="button" onClick={() => cancelEnrollment(cancellationTarget)} disabled={savingCancellation}>{savingCancellation ? 'Anulando…' : 'Confirmar anulación'}</button>
            </div>
          </div>}
        </section>
      ) : activeModule === 'Participantes' ? (
        <section className="work-section">
          <button className="back-button" type="button" onClick={() => setActiveModule('')}>← Volver a módulos</button>
          <div className="section-heading">
            <div><p className="eyebrow">PARTICIPANTES DEL CICLO</p><h2>Participantes</h2><p className="work-intro">Aquí se muestran únicamente las personas inscritas en el año seleccionado. El expediente personal se conserva para reutilizarlo en años posteriores.</p></div>
            <span className="module-count">{participants.length} inscritos</span>
          </div>

          {selectedParticipant ? (
            <div className="participant-profile">
              <button className="back-button" type="button" onClick={() => setSelectedParticipant(null)}>← Volver a participantes</button>
              <div className="profile-header">
                <div>
                  <p className="eyebrow">EXPEDIENTE INDIVIDUAL</p>
                  <h3>{selectedParticipant.nombre_completo}</h3>
                  <p className="profile-code">{selectedParticipant.codigo || 'Código pendiente'} · {selectedParticipant.iglesia || 'Sin iglesia asignada'}</p>
                  <p className="profile-code"><strong>Nivel inscrito:</strong> {selectedParticipant.nivel_numero ? `N${selectedParticipant.nivel_numero} — ${selectedParticipant.nivel_nombre || ''}` : ['mensajero', 'cocina'].includes(selectedParticipant.tipo_participante) ? 'No aplica' : 'No asignado en este año'}</p>
                  <p className="profile-code"><strong>Grupo:</strong> {selectedParticipantGroup ? `Grupo ${selectedParticipantGroup.numero}${selectedParticipantGroup.nombre ? ` · ${selectedParticipantGroup.nombre}` : ''}` : 'Sin grupo asignado en este año'}</p>
                </div>
                <span className={selectedParticipant.activo ? 'status-active' : 'status-inactive'}>{selectedParticipant.activo ? 'Activo' : 'Inactivo'}</span>
              </div>
              <div className="profile-edit-actions">
                {profile?.rol === 'coordinacion_general' && !editingParticipant && <button className="primary-button" type="button" onClick={() => { setParticipantError(''); setParticipantBeforeEdit({ ...selectedParticipant }); setEditingParticipant(true); }}>Editar datos</button>}
              </div>
              {participantError && <p className="auth-error" role="alert">{participantError}</p>}
              {profile?.rol === 'coordinacion_general' && editingParticipant && (
                <form className="church-form participant-form profile-edit-form" onSubmit={handleSaveParticipantChanges}>
                  <p className="eyebrow">EDITAR INFORMACIÓN DEL PARTICIPANTE</p>
                  <div className="participant-fields">
                    <div className="participant-field">
                      <label htmlFor="edit-participant-name">Nombre completo *</label>
                      <input id="edit-participant-name" value={selectedParticipant.nombre_completo || ''} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, nombre_completo: event.target.value })} maxLength={180} required />
                    </div>
                    <div className="participant-field">
                      <label htmlFor="edit-participant-church">Iglesia</label>
                      <select id="edit-participant-church" value={selectedParticipant.iglesia_id || ''} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, iglesia_id: event.target.value })}>
                        <option value="">Sin iglesia asignada</option>
                        {selectedParticipant.iglesia_id && !churches.some((church) => church.id === selectedParticipant.iglesia_id) && <option value={selectedParticipant.iglesia_id}>{selectedParticipant.iglesia} (inactiva)</option>}
                        {churches.map((church) => <option key={church.id} value={church.id}>{church.nombre}</option>)}
                      </select>
                    </div>
                    <div className="participant-field">
                      <label htmlFor="edit-participant-type">Asiste como *</label>
                      <select id="edit-participant-type" value={selectedParticipant.tipo_participante || ''} onChange={(event) => {
                          const nextType = event.target.value;
                          const supportType = ['mensajero', 'cocina'].includes(nextType);
                          const showBookAndGuidelines = ['joven', 'servidor', 'entrenante'].includes(nextType);
                          setSelectedParticipant({
                            ...selectedParticipant,
                            tipo_participante: nextType,
                            sistema_educativo: supportType || nextType === 'entrenante' ? '' : (nextType === 'joven' && selectedParticipant.sistema_educativo === 'no_aplica' ? '' : selectedParticipant.sistema_educativo),
                            anio_escolar: supportType ? '' : selectedParticipant.anio_escolar,
                            semestre: nextType === 'entrenante' ? (selectedParticipant.semestre || '') : '',
                            necesita_libro: showBookAndGuidelines ? selectedParticipant.necesita_libro : false,
                            formulario_directrices_firmado: showBookAndGuidelines ? selectedParticipant.formulario_directrices_firmado : false,
                          });
                        }} required>
                        <option value="">Seleccionar</option><option value="joven">Joven</option><option value="servidor">Servidor</option><option value="entrenante">Entrenante</option><option value="mensajero">Mensajero</option><option value="cocina">Cocina</option>
                      </select>
                    </div>
                    {!['mensajero', 'cocina', 'entrenante'].includes(selectedParticipant.tipo_participante) && (
                      <div className="participant-field">
                        <label htmlFor="edit-participant-education-system">Sistema educativo</label>
                        <select id="edit-participant-education-system" value={selectedParticipant.sistema_educativo || ''} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, sistema_educativo: event.target.value })}>
                          <option value="">Seleccionar</option><option value="nacional">Nacional</option><option value="americano">Americano</option>
                          {selectedParticipant.tipo_participante === 'servidor' && <option value="no_aplica">No aplica</option>}
                        </select>
                      </div>
                    )}
                    {!['mensajero', 'cocina'].includes(selectedParticipant.tipo_participante) && (
                      <div className="participant-field">
                        <label htmlFor="edit-participant-school-year">Año escolar (último completado)</label>
                        <select id="edit-participant-school-year" value={selectedParticipant.anio_escolar || ''} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, anio_escolar: event.target.value })}>
                          <option value="">Seleccionar</option><option value="Sexto">Sexto</option><option value="Séptimo">Séptimo</option><option value="Octavo">Octavo</option><option value="Noveno">Noveno</option><option value="Décimo">Décimo</option><option value="Undécimo">Undécimo</option><option value="Duodécimo">Duodécimo</option><option value="Universidad">Universidad</option><option value="Graduado">Graduado</option><option value="ETC">ETC</option>
                        </select>
                      </div>
                    )}
                    {selectedParticipant.tipo_participante === 'entrenante' && (
                      <div className="participant-field">
                        <label htmlFor="edit-participant-semester">Semestre</label>
                        <select id="edit-participant-semester" value={selectedParticipant.semestre || ''} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, semestre: event.target.value })}>
                          <option value="">Seleccionar</option><option value="I">I Semestre</option><option value="II">II Semestre</option><option value="III">III Semestre</option><option value="IV">IV Semestre</option>
                        </select>
                      </div>
                    )}
                    <div className="participant-field">
                      <label htmlFor="edit-participant-birth">Fecha de nacimiento</label>
                      <input id="edit-participant-birth" type="date" value={selectedParticipant.fecha_nacimiento || ''} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, fecha_nacimiento: event.target.value })} />
                    </div>
                    <div className="participant-field">
                      <label htmlFor="edit-participant-sex">Sexo *</label>
                      <select id="edit-participant-sex" value={selectedParticipant.sexo || ''} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, sexo: event.target.value })} required>
                        <option value="">Seleccionar</option><option value="F">F — Hermana</option><option value="M">M — Hermano</option>
                      </select>
                    </div>
                    <div className="participant-field">
                      <label htmlFor="edit-participant-phone">Teléfono del participante</label>
                      <input id="edit-participant-phone" type="tel" value={selectedParticipant.telefono || ''} maxLength={30} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, telefono: event.target.value })} />
                    </div>
                    <div className="participant-field">
                      <label htmlFor="edit-participant-email">E-mail</label>
                      <input id="edit-participant-email" type="email" value={selectedParticipant.correo_registro || ''} maxLength={180} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, correo_registro: event.target.value })} />
                    </div>
                    {['joven', 'servidor', 'entrenante'].includes(selectedParticipant.tipo_participante) && (
                      <div className="participant-field">
                        <label htmlFor="edit-participant-book">¿Necesita libro?</label>
                        <select id="edit-participant-book" value={selectedParticipant.necesita_libro ? 'true' : 'false'} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, necesita_libro: event.target.value === 'true' })}>
                          <option value="false">No</option><option value="true">Sí</option>
                        </select>
                      </div>
                    )}
                    <div className="participant-field">
                      <label htmlFor="edit-participant-diet">Dieta especial por salud</label>
                      <input id="edit-participant-diet" value={selectedParticipant.dieta_especial || ''} maxLength={300} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, dieta_especial: event.target.value })} />
                    </div>
                    {['joven', 'servidor', 'entrenante'].includes(selectedParticipant.tipo_participante) && (
                      <div className="participant-field">
                        <label htmlFor="edit-participant-guidelines">¿Firmó el formulario de directrices?</label>
                        <select id="edit-participant-guidelines" value={selectedParticipant.formulario_directrices_firmado ? 'true' : 'false'} onChange={(event) => setSelectedParticipant({ ...selectedParticipant, formulario_directrices_firmado: event.target.value === 'true' })}>
                          <option value="false">No</option><option value="true">Sí</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="participant-edit-buttons">
                    <button className="text-button" type="button" onClick={() => { setSelectedParticipant(participantBeforeEdit); setParticipantBeforeEdit(null); setEditingParticipant(false); setParticipantError(''); }}>Cancelar</button>
                    <button className="primary-button" type="submit" disabled={savingParticipantChanges || !selectedParticipant.nombre_completo?.trim() || !selectedParticipant.sexo || !selectedParticipant.tipo_participante}>{savingParticipantChanges ? 'Guardando…' : 'Guardar cambios'}</button>
                  </div>
                </form>
              )}
              <div className="profile-grid">
                <article className="profile-card">
                  <p className="eyebrow">DATOS PERSONALES</p>
                  <dl>
                    <div><dt>Fecha de nacimiento</dt><dd>{selectedParticipant.fecha_nacimiento ? new Date(selectedParticipant.fecha_nacimiento + 'T00:00:00').toLocaleDateString('es-HN') : 'No registrada'}</dd></div>
                    <div><dt>Edad actual</dt><dd>{selectedParticipant.fecha_nacimiento ? `${calculateAge(selectedParticipant.fecha_nacimiento)} años` : 'No registrada'}</dd></div>
                    <div><dt>Sexo</dt><dd>{selectedParticipant.sexo === 'F' ? 'Hermana' : selectedParticipant.sexo === 'M' ? 'Hermano' : 'No registrado'}</dd></div>
                    <div><dt>Asiste como</dt><dd>{({ joven: 'Joven', servidor: 'Servidor', entrenante: 'Entrenante', mensajero: 'Mensajero', cocina: 'Cocina' })[selectedParticipant.tipo_participante] || 'Pendiente de selección'}</dd></div>
                    {selectedParticipant.tipo_participante !== 'entrenante' && !['mensajero', 'cocina'].includes(selectedParticipant.tipo_participante) && <div><dt>Sistema educativo</dt><dd>{selectedParticipant.sistema_educativo === 'nacional' ? 'Nacional' : selectedParticipant.sistema_educativo === 'americano' ? 'Americano' : selectedParticipant.sistema_educativo === 'no_aplica' ? 'No aplica' : 'No registrado'}</dd></div>}
                    {!['mensajero', 'cocina'].includes(selectedParticipant.tipo_participante) && <div><dt>Año escolar (último completado)</dt><dd>{selectedParticipant.anio_escolar || 'No registrado'}</dd></div>}
                    {selectedParticipant.tipo_participante === 'entrenante' && <div><dt>Semestre</dt><dd>{selectedParticipant.semestre ? `${selectedParticipant.semestre} Semestre` : 'No registrado'}</dd></div>}
                    <div><dt>Teléfono</dt><dd>{selectedParticipant.telefono || 'No registrado'}</dd></div>
                    <div><dt>E-mail</dt><dd>{selectedParticipant.correo_registro || 'No registrado'}</dd></div>
                    <div><dt>Escolaridad según formulario</dt><dd>{selectedParticipant.escolaridad_formulario || 'No registrada'}</dd></div>
                  </dl>
                </article>
                <article className="profile-card">
                  <p className="eyebrow">INFORMACIÓN PARA LA ESCUELA</p>
                  <dl>
                    <div><dt>Necesita libro</dt><dd>{['joven', 'entrenante'].includes(selectedParticipant.tipo_participante) ? 'Sí' : 'No'}</dd></div>
                    <div><dt>Dieta especial por salud</dt><dd>{selectedParticipant.dieta_especial || 'Ninguna registrada'}</dd></div>
                    <div><dt>Formulario de directrices</dt><dd>{selectedParticipant.formulario_directrices_firmado ? 'Firmado' : 'Pendiente'}</dd></div>
                  </dl>
                </article>
                <article className="profile-card profile-history">
                  <p className="eyebrow">HISTORIAL DE PARTICIPACIÓN</p>
                  <strong>Inscripciones por año</strong>
                  <p>El historial aparecerá aquí cuando terminemos de configurar el módulo de Inscripciones. Los datos actuales del participante se conservan sin cambios.</p>
                </article>
              </div>
            </div>
          ) : (
            <>


              {participantError && <p className="auth-error" role="alert">{participantError}</p>}
              <div className="finance-toolbar participant-filters">
                <label htmlFor="participant-search">Buscar</label>
                <input id="participant-search" type="search" value={participantSearch} onChange={(event) => setParticipantSearch(event.target.value)} placeholder="Nombre o apellido" />
                <label htmlFor="participant-locality-filter">Localidad</label>
                <select id="participant-locality-filter" value={participantLocalityFilter} onChange={(event) => setParticipantLocalityFilter(event.target.value)}>
                  <option value="">Todas</option>
                  {[...new Set(participants.map((person) => person.iglesia).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')).map((locality) => <option key={locality} value={locality}>{locality}</option>)}
                </select>
                <label htmlFor="participant-level-filter">Nivel</label>
                <select id="participant-level-filter" value={participantLevelFilter} onChange={(event) => setParticipantLevelFilter(event.target.value)}>
                  <option value="">Todos</option>
                  {[...new Map(participants.filter((person) => person.nivel_numero != null).map((person) => [person.nivel_numero, person.nivel_nombre])).entries()].sort((a, b) => Number(a[0]) - Number(b[0])).map(([number, name]) => <option key={number} value={String(number)}>N{number}{name ? ` · ${name}` : ''}</option>)}
                </select>
                <label htmlFor="participant-sex-filter">Sexo</label>
                <select id="participant-sex-filter" value={participantSexFilter} onChange={(event) => setParticipantSexFilter(event.target.value)}>
                  <option value="">Todos</option><option value="F">Hermana</option><option value="M">Hermano</option>
                </select>
                <label htmlFor="participant-type-filter">Asiste como</label>
                <select id="participant-type-filter" value={participantTypeFilter} onChange={(event) => setParticipantTypeFilter(event.target.value)}>
                  <option value="">Todos</option>
                  <option value="joven">Joven</option>
                  <option value="servidor">Servidor</option>
                  <option value="entrenante">Entrenante</option>
                  <option value="mensajero">Mensajero</option>
                  <option value="cocina">Cocina</option>
                </select>
                <button className="text-button" type="button" onClick={() => { setParticipantSearch(''); setParticipantLocalityFilter(''); setParticipantLevelFilter(''); setParticipantSexFilter(''); setParticipantTypeFilter(''); }} disabled={!participantSearch && !participantLocalityFilter && !participantLevelFilter && !participantSexFilter && !participantTypeFilter}>Limpiar filtros</button>
              </div>
              {profile?.rol === 'coordinacion_general' && <div className="participant-add-area">
                <button className="primary-button" type="button" onClick={() => { setShowAddParticipant(current => !current); setParticipantError(''); }}>
                  {showAddParticipant ? 'Cancelar' : '+ Añadir participante'}
                </button>
                {showAddParticipant && (
                  <form className="church-form participant-form" onSubmit={handleAddParticipant}>
                                  <label htmlFor="participant-name">Agregar participante</label>
                                  <div className="participant-fields">
                                    <div className="participant-field">
                                      <label htmlFor="participant-name">Nombre completo *</label>
                                      <input id="participant-name" value={participantName} onChange={(event) => { setParticipantName(event.target.value); setConfirmDuplicate(false); }} placeholder="Nombre y apellidos" maxLength={180} required />
                                    </div>
                                    <div className="participant-field">
                                      <label htmlFor="participant-church">Iglesia</label>
                                      <select id="participant-church" value={participantChurch} onChange={(event) => setParticipantChurch(event.target.value)}>
                                        <option value="">Sin iglesia asignada</option>
                                        {churches.map((church) => <option key={church.id} value={church.id}>{church.nombre}</option>)}
                                      </select>
                                    </div>
                                    <div className="participant-field">
                                      <label htmlFor="participant-type">Asiste como *</label>
                                      <select id="participant-type" value={participantType} onChange={(event) => {
                                        const nextType = event.target.value;
                                        setParticipantType(nextType);
                                        if (['mensajero', 'cocina', 'entrenante'].includes(nextType)) {
                                          setParticipantEducationSystem('');
                                          if (['mensajero', 'cocina'].includes(nextType)) setParticipantSchoolYear('');
                                        }
                                        if (nextType !== 'entrenante') setParticipantSemester('');
                                        if (nextType === 'joven' && participantEducationSystem === 'no_aplica') {
                                          setParticipantEducationSystem('');
                                        }
                                        if (!['joven', 'servidor', 'entrenante'].includes(nextType)) {
                                          setParticipantNeedsBook('false');
                                          setParticipantGuidelinesSigned('false');
                                        }
                                      }} required>
                                        <option value="">Seleccionar</option><option value="joven">Joven</option><option value="servidor">Servidor</option><option value="entrenante">Entrenante</option><option value="mensajero">Mensajero</option><option value="cocina">Cocina</option>
                                      </select>
                                    </div>
                                    {!['mensajero', 'cocina', 'entrenante'].includes(participantType) && (
                                      <div className="participant-field">
                                        <label htmlFor="participant-education-system">Sistema educativo</label>
                                        <select id="participant-education-system" value={participantEducationSystem} onChange={(event) => setParticipantEducationSystem(event.target.value)}>
                                          <option value="">Seleccionar</option><option value="nacional">Nacional</option><option value="americano">Americano</option>
                                          {participantType === 'servidor' && <option value="no_aplica">No aplica</option>}
                                        </select>
                                      </div>
                                    )}
                                    {!['mensajero', 'cocina'].includes(participantType) && (
                                      <div className="participant-field">
                                        <label htmlFor="participant-school-year">Año escolar (último completado)</label>
                                        <select id="participant-school-year" value={participantSchoolYear} onChange={(event) => setParticipantSchoolYear(event.target.value)}>
                                          <option value="">Seleccionar</option><option value="Sexto">Sexto</option><option value="Séptimo">Séptimo</option><option value="Octavo">Octavo</option><option value="Noveno">Noveno</option><option value="Décimo">Décimo</option><option value="Undécimo">Undécimo</option><option value="Duodécimo">Duodécimo</option><option value="Universidad">Universidad</option><option value="Graduado">Graduado</option><option value="ETC">ETC</option>
                                        </select>
                                      </div>
                                    )}
                                    {participantType === 'entrenante' && (
                                      <div className="participant-field">
                                        <label htmlFor="participant-semester">Semestre</label>
                                        <select id="participant-semester" value={participantSemester} onChange={(event) => setParticipantSemester(event.target.value)}>
                                          <option value="">Seleccionar</option><option value="I">I Semestre</option><option value="II">II Semestre</option><option value="III">III Semestre</option><option value="IV">IV Semestre</option>
                                        </select>
                                      </div>
                                    )}
                                    <div className="participant-field">
                                      <label htmlFor="participant-birth">Fecha de nacimiento</label>
                                      <input id="participant-birth" type="date" value={participantBirthDate} onChange={(event) => setParticipantBirthDate(event.target.value)} max={new Date().toISOString().slice(0, 10)} />
                                      {participantBirthDate && <small className="field-hint">Edad actual: {calculateAge(participantBirthDate)} años</small>}
                                    </div>
                                    <div className="participant-field">
                                      <label htmlFor="participant-sex">Sexo *</label>
                                      <select id="participant-sex" value={participantSex} onChange={(event) => setParticipantSex(event.target.value)} required>
                                        <option value="">Seleccionar</option>
                                        <option value="F">F — Hermana</option>
                                        <option value="M">M — Hermano</option>
                                      </select>
                                    </div>
                                    <div className="participant-field">
                                      <label htmlFor="participant-phone">Teléfono del participante</label>
                                      <input id="participant-phone" type="tel" value={participantPhone} onChange={(event) => setParticipantPhone(event.target.value)} placeholder="Número de contacto" maxLength={30} />
                                    </div>
                                    {['joven', 'servidor', 'entrenante'].includes(participantType) && (
                                      <div className="participant-field">
                                        <label htmlFor="participant-needs-book">¿Necesita libro?</label>
                                        <select id="participant-needs-book" value={participantNeedsBook} onChange={(event) => setParticipantNeedsBook(event.target.value)}>
                                          <option value="false">No</option>
                                          <option value="true">Sí</option>
                                        </select>
                                      </div>
                                    )}
                                    <div className="participant-field">
                                      <label htmlFor="participant-diet">Dieta especial por salud (opcional)</label>
                                      <input id="participant-diet" value={participantDiet} onChange={(event) => setParticipantDiet(event.target.value)} placeholder="Indica solo la restricción o alimento que debemos evitar" maxLength={300} />
                                    </div>
                                    {['joven', 'servidor', 'entrenante'].includes(participantType) && (
                                      <div className="participant-field">
                                        <label htmlFor="participant-guidelines">¿Firmó el formulario de directrices?</label>
                                        <select id="participant-guidelines" value={participantGuidelinesSigned} onChange={(event) => setParticipantGuidelinesSigned(event.target.value)}>
                                          <option value="false">No</option>
                                          <option value="true">Sí</option>
                                        </select>
                                      </div>
                                    )}
                                  </div>
                                  {hasDuplicateParticipant && (
                                    <label className="duplicate-confirm">
                                      <input type="checkbox" checked={confirmDuplicate} onChange={(event) => setConfirmDuplicate(event.target.checked)} />
                                      Ya verifiqué que es otra persona y no un registro duplicado.
                                    </label>
                                  )}
                                  <div className="participant-submit">
                                    <button className="primary-button" type="submit" disabled={savingParticipant || !participantName.trim() || !participantSex || !participantType || (hasDuplicateParticipant && !confirmDuplicate)}>{savingParticipant ? 'Guardando…' : 'Agregar participante'}</button>
                                  </div>
                  </form>
                )}
              </div>}
              {(() => {
                const normalize = (value) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
                const search = normalize(participantSearch.trim());
                const hasFilters = Boolean(search || participantLocalityFilter || participantLevelFilter || participantSexFilter || participantTypeFilter);
                const filteredParticipants = participants.filter((person) =>
                  (!search || normalize(person.nombre_completo).includes(search)) &&
                  (!participantLocalityFilter || person.iglesia === participantLocalityFilter) &&
                  (!participantLevelFilter || String(person.nivel_numero ?? '') === participantLevelFilter) &&
                  (!participantSexFilter || person.sexo === participantSexFilter) &&
                  (!participantTypeFilter || person.tipo_participante === participantTypeFilter)
                );
                return hasFilters
                  ? <p className="field-hint" aria-live="polite">{filteredParticipants.length} de {participants.length} participantes encontrados</p>
                  : <p className="field-hint">Escribe un nombre o selecciona uno o más filtros para consultar participantes.</p>;
              })()}
              <div className="participant-list participant-directory-list">
                {(() => {
                  const normalize = (value) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
                  const search = normalize(participantSearch.trim());
                  const hasFilters = Boolean(search || participantLocalityFilter || participantLevelFilter || participantSexFilter || participantTypeFilter);
                  const filteredParticipants = participants.filter((person) =>
                    (!search || normalize(person.nombre_completo).includes(search)) &&
                    (!participantLocalityFilter || person.iglesia === participantLocalityFilter) &&
                    (!participantLevelFilter || String(person.nivel_numero ?? '') === participantLevelFilter) &&
                    (!participantSexFilter || person.sexo === participantSexFilter) &&
                    (!participantTypeFilter || person.tipo_participante === participantTypeFilter)
                  );
                  if (participantsLoading) return <p className="empty-state">Cargando participantes…</p>;
                  if (participants.length === 0) return <div className="empty-state"><strong>Aún no hay participantes registrados.</strong><span>Cuando agregues uno, aparecerá en esta lista.</span></div>;
                  if (!hasFilters) return <p className="empty-state">Los participantes aparecerán aquí cuando realices una búsqueda o selecciones algún filtro.</p>;
                  if (filteredParticipants.length === 0) return <p className="empty-state">No hay participantes que coincidan con estos filtros.</p>;
                  return filteredParticipants.map((participant) => (
                    <article className="participant-row" key={participant.id}>
                      <div className="participant-info">
                        <strong>{participant.nombre_completo}</strong>
                        <span>{participant.iglesia || 'Sin iglesia asignada'}{participant.codigo ? ` · Código: ${participant.codigo}` : ''}</span>
                        <span>{({ joven: 'Joven', servidor: 'Servidor', entrenante: 'Entrenante', mensajero: 'Mensajero', cocina: 'Cocina' })[participant.tipo_participante] || 'Pendiente de selección'}{participant.anio_escolar ? ` · ${participant.anio_escolar}` : ''}{participant.semestre ? ` · ${participant.semestre} Semestre` : ''}</span>
                        {(participant.fecha_nacimiento || participant.sexo) && <span>{participant.fecha_nacimiento ? `Edad: ${calculateAge(participant.fecha_nacimiento)} años` : ''}{participant.fecha_nacimiento && participant.sexo ? ' · ' : ''}{participant.sexo || ''}</span>}
                        <span className={participant.activo ? 'status-active' : 'status-inactive'}>{participant.activo ? 'Activo' : 'Inactivo'}</span>
                      </div>
                      <div className="participant-actions">
                        <button className="text-button" type="button" onClick={() => setSelectedParticipant(participant)}>Ver ficha</button>
                        {profile?.rol === 'coordinacion_general' && <button className="text-button" type="button" onClick={() => handleToggleParticipant(participant)}>{participant.activo ? 'Inhabilitar' : 'Habilitar'}</button>}
                      </div>
                    </article>
                  ));
                })()}
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <section className="welcome">
            <img className="school-logo" src="/logo-escuela-verdad.png" alt="Logo oficial de Escuela de la Verdad" />
            <div className="welcome-copy">
              <p className="eyebrow">SISTEMA DE GESTIÓN</p>
              <h1>Escuela de la Verdad</h1>
              <p className="motto">DIOS <span>·</span> EDUCACIÓN <span>·</span> CARÁCTER</p>
              <p className="intro">Un espacio para organizar la información de iglesias, participantes, inscripciones y actividades de la Escuela de la Verdad.</p>
              <div className="connection-note connected"><span className="connection-dot" />Sesión iniciada correctamente</div>
              {profileLoading && <p className="auth-description">Comprobando permisos del perfil…</p>}
              {profileError && <p className="auth-error" role="alert">{profileError}</p>}
              {profile && <p className="auth-description">Perfil verificado: {profile.nombre} · {profile.rol}</p>}
            </div>
          </section>
          <section className="modules-section">
            <div className="section-heading">
              <div><p className="eyebrow">ÁREAS DEL SISTEMA</p><h2>Módulos de trabajo</h2></div>
              <span className="module-count">10 módulos</span>
            </div>
            <div className="module-grid">
              {modules.filter((module) => ['Iglesias', 'Participantes', 'Inscripciones', 'Finanzas', 'Reportes', 'Grupos de estudio', 'Cabañas', 'Administración de usuarios', 'Niños', 'Registro'].includes(module.title) && (profile?.rol === 'coordinacion_general' || (profile?.rol === 'consulta' && ['Iglesias', 'Participantes', 'Inscripciones', 'Grupos de estudio', 'Cabañas', 'Reportes', 'Niños'].includes(module.title)) || (profile?.rol === 'finanzas' && ['Finanzas', 'Reportes'].includes(module.title)) || (profile?.rol === 'coordinador' && module.title === 'Niños'))).map((module) => (
                <button className="module-card module-card-button" key={module.number} type="button" onClick={() => setActiveModule(module.title)}>
                  <span className="module-number">{module.number}</span>
                  <h3>{module.title}</h3>
                  <p>{module.description}</p>
                  <span className="module-arrow" aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
        </div>
      </div>
      <footer>Escuela de la Verdad · Honduras</footer>
    </main>
  );
}
