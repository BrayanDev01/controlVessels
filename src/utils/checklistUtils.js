// Regras de pontuação e helpers do módulo de Checklist.
// ATENÇÃO: a mesma lógica existe no Cloud Code (back4app/cloud/checklist.js).
// Se mudar os pesos aqui, mude lá também.

export const CRITICIDADES = [
    { label: 'Leve', value: 'leve', peso: 1, severity: 'info' },
    { label: 'Moderado', value: 'moderado', peso: 3, severity: 'warning' },
    { label: 'Crítico', value: 'critico', peso: 10, severity: 'danger' },
];

export const TIPOS_CAMPO = [
    { label: 'Conforme / Não conforme', value: 'conformidade', icon: 'pi pi-check-square', avaliado: true },
    { label: 'Seleção (lista)', value: 'select', icon: 'pi pi-list', avaliado: true },
    { label: 'Número (faixa)', value: 'numero', icon: 'pi pi-hashtag', avaliado: true },
    { label: 'Texto curto', value: 'texto', icon: 'pi pi-pencil', avaliado: false },
    { label: 'Texto longo', value: 'textarea', icon: 'pi pi-align-left', avaliado: false },
    { label: 'Data', value: 'data', icon: 'pi pi-calendar', avaliado: false },
    { label: 'Foto / Arquivo', value: 'foto', icon: 'pi pi-camera', avaliado: false },
];

export const OPCOES_CONFORMIDADE = [
    { label: 'Conforme', value: 'conforme' },
    { label: 'Não conforme', value: 'nao_conforme' },
    { label: 'N/A', value: 'na' },
];

export const STATUS_PLANO = ['Aberto', 'Em andamento', 'Concluído'];

export const tipoAvaliado = (tipo) => !!TIPOS_CAMPO.find((t) => t.value === tipo)?.avaliado;
export const tipoLabel = (tipo) => TIPOS_CAMPO.find((t) => t.value === tipo)?.label ?? tipo;
export const criticidadeInfo = (v) => CRITICIDADES.find((c) => c.value === v) || { label: '-', value: null, peso: 0, severity: 'info' };

export function uid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function vazio(v) {
    return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Diz se a resposta de um item é uma NÃO CONFORMIDADE. */
export function isNaoConforme(item, valor) {
    if (vazio(valor)) return false;
    switch (item.tipo) {
        case 'conformidade':
            return valor === 'nao_conforme';
        case 'select':
            return !!(item.opcoes || []).find((o) => o.label === valor)?.naoConforme;
        case 'numero': {
            const n = Number(valor);
            if (item.min !== null && item.min !== undefined && n < item.min) return true;
            if (item.max !== null && item.max !== undefined && n > item.max) return true;
            return false;
        }
        default:
            return false; // texto, data, foto: informativos
    }
}

/**
 * Calcula pontuação e resultado.
 * - Qualquer item CRÍTICO não conforme => Crítico (Bloqueado)
 * - Pontuação >= limiteCritico do modelo (se > 0) => Crítico (Bloqueado)
 * - Alguma NC sem bloquear => Liberado com ressalvas
 */
export function avaliarChecklist(respostas, limiteCritico = 0) {
    const ncPorCriticidade = { leve: 0, moderado: 0, critico: 0 };
    let pontuacao = 0;

    respostas.forEach((r) => {
        if (r.naoConforme && ncPorCriticidade[r.criticidade] !== undefined) {
            ncPorCriticidade[r.criticidade]++;
            pontuacao += criticidadeInfo(r.criticidade).peso;
        }
    });

    const totalNaoConformes = ncPorCriticidade.leve + ncPorCriticidade.moderado + ncPorCriticidade.critico;
    const bloqueado = ncPorCriticidade.critico > 0 || (limiteCritico > 0 && pontuacao >= limiteCritico);

    let resultado = 'Liberado';
    if (bloqueado) resultado = 'Crítico';
    else if (totalNaoConformes > 0) resultado = 'Liberado com ressalvas';

    return { pontuacao, ncPorCriticidade, totalNaoConformes, resultado, status: bloqueado ? 'Bloqueado' : 'Liberado' };
}

/** Itens que viram plano de ação quando o checklist é Crítico. */
export function itensParaPlanoDeAcao(respostas) {
    const ncs = respostas.filter((r) => r.naoConforme);
    const graves = ncs.filter((r) => r.criticidade === 'critico' || r.criticidade === 'moderado');
    // se bloqueou só por soma de itens leves, todos viram plano
    return graves.length ? graves : ncs;
}

export function formatDate(value, withTime = false) {
    if (!value) return '-';
    const d = new Date(value.iso ?? value);
    if (isNaN(d)) return '-';
    return withTime
        ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
        : d.toLocaleDateString('pt-BR');
}

export function toParseDate(d) {
    if (!d) return null;
    return { __type: 'Date', iso: new Date(d).toISOString() };
}

export function fromParseDate(d) {
    if (!d) return null;
    return new Date(d.iso ?? d);
}

export function valorLegivel(r) {
    const v = r.valor;
    if (vazio(v)) return '-';
    if (r.tipo === 'conformidade') return OPCOES_CONFORMIDADE.find((o) => o.value === v)?.label ?? v;
    if (r.tipo === 'data') return formatDate(v);
    if (r.tipo === 'foto') return `${v.length} arquivo(s)`;
    if (r.tipo === 'numero' && r.unidade) return `${v} ${r.unidade}`;
    return String(v);
}

export function resultadoSeverity(resultado) {
    return { 'Liberado': 'success', 'Liberado com ressalvas': 'warning', 'Crítico': 'danger' }[resultado] || 'info';
}

export function statusSeverity(status) {
    return { 'Liberado': 'success', 'Bloqueado': 'danger', 'Liberado após ação': 'info' }[status] || 'info';
}

export function statusPlanoSeverity(status) {
    return { 'Aberto': 'danger', 'Em andamento': 'warning', 'Concluído': 'success' }[status] || 'info';
}
