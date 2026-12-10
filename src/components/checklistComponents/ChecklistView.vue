<script>
import { list, pointer } from '../../services/checklistApi.js';
import {
    STATUS_EXEC,
    criticidadeInfo,
    isLiberadoGestor,
    planoLabel,
    prazoInfo,
    formatDate,
    isBloqueado,
    resultadoSeverity,
    statusPlanoSeverity,
    statusSeverity,
    tipoAvaliado,
    valorLegivel,
} from '../../utils/checklistUtils.js';
import EvidenceGallery from './EvidenceGallery.vue';

export default {
    components: { EvidenceGallery },
    props: {
        visible: Boolean,
        execution: { type: Object, default: null },
    },
    emits: ['update:visible', 'openPlan', 'realizarPasso2', 'solicitarLiberacao', 'assinarLiberacao', 'exportar'],
    data() {
        return { planos: [], loadingPlanos: false };
    },
    computed: {
        passos() {
            const e = this.execution || {};
            return [
                { n: 1, nome: 'Chegada', dados: e.passo1 },
                { n: 2, nome: 'Saída', dados: e.passo2 },
            ];
        },
        lp() {
            return this.execution?.liberacaoPendencia || null;
        },
        bloqueado() {
            return isBloqueado(this.execution?.status);
        },
        podeSolicitar() {
            return this.bloqueado && this.lp?.status !== 'Solicitada';
        },
        /** linhas da tabela de comparação: um item por linha, passo 1 x passo 2 */
        comparacao() {
            const p1 = this.execution?.passo1?.respostas || [];
            const p2 = Object.fromEntries((this.execution?.passo2?.respostas || []).map((r) => [r.id, r]));
            return p1.map((r) => ({ item: r, p1: r, p2: p2[r.id] || null }));
        },
    },
    watch: {
        visible(v) {
            if (v && this.execution) this.getPlanos();
        },
        execution() {
            if (this.visible && this.execution) this.getPlanos();
        },
    },
    methods: {
        criticidadeInfo,
        planoLabel,
        prazoInfo,
        formatDate,
        resultadoSeverity,
        statusSeverity,
        statusPlanoSeverity,
        valorLegivel,
        isAvaliado: tipoAvaliado,
        async getPlanos() {
            this.loadingPlanos = true;
            try {
                this.planos = await list('ChecklistActionPlan', {
                    where: JSON.stringify({
                        $or: [
                            { execution: pointer('ChecklistExecution', this.execution.objectId) },
                            { execucoesAnteriores: this.execution.objectId },
                        ],
                    }),
                    order: 'passo,createdAt',
                });
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingPlanos = false;
            }
        },
        planosDoPasso(n) {
            return this.planos.filter((p) => p.execution?.objectId === this.execution.objectId && (p.passo || 1) === n);
        },
        /** pendências que este checklist deixou e que foram assumidas pelo checklist seguinte da embarcação */
        planosTransferidos() {
            return this.planos.filter((p) => p.execution?.objectId !== this.execution.objectId);
        },
        estadoPasso2() {
            const s = this.execution?.status;
            if (this.execution?.passo2) return 'feito';
            if (s === STATUS_EXEC.AG_P2) return 'disponivel';
            if (isLiberadoGestor(s)) return 'dispensado';
            return 'bloqueado';
        },
        close() {
            this.$emit('update:visible', false);
        },
    },
};
</script>

<template>
    <Dialog
        :visible="visible"
        @update:visible="close"
        modal
        maximizable
        :draggable="false"
        :header="execution ? `${execution.templateName} — ${execution.objeto}` : 'Checklist'"
        :style="{ width: '85vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div v-if="execution" class="view">
            <!-- Cabeçalho -->
            <div class="topBar">
                <div class="infoBlock">
                    <span class="infoTitle">Status</span>
                    <Tag :value="execution.status" :severity="statusSeverity(execution.status)" />
                </div>
                <div class="infoBlock" v-if="execution.dataLiberacao">
                    <span class="infoTitle">Liberado em</span>
                    <span class="infoAnswer">{{ formatDate(execution.dataLiberacao, true) }}</span>
                </div>
                <div class="grow"></div>
                <Button
                    icon="pi pi-file-pdf"
                    label="Exportar PDF"
                    class="pdfButton"
                    @click="$emit('exportar', execution)"
                />
                <Button
                    v-if="podeSolicitar"
                    icon="pi pi-exclamation-circle"
                    label="Solicitar liberação com pendência"
                    class="warnButton"
                    @click="$emit('solicitarLiberacao', execution)"
                />
            </div>

            <!-- Liberação com pendência -->
            <div v-if="lp" class="banner" :class="{ Solicitada: 'warning', Assinada: 'info', Recusada: 'danger', Cancelada: 'muted' }[lp.status]">
                <i class="pi pi-file-edit"></i>
                <div class="grow">
                    <template v-if="lp.status === 'Solicitada'">
                        <b>Liberação com pendência aguardando assinatura</b> de {{ lp.gestorNome }} ({{ lp.gestorEmail }}).<br />
                        Solicitado por {{ lp.solicitadoPor }} em {{ formatDate(lp.solicitadoEm, true) }} — "{{ lp.justificativa }}"
                    </template>
                    <template v-else-if="lp.status === 'Assinada'">
                        <b>Liberado pelo Gestor</b> — assinado por {{ lp.assinadoPor }} em {{ formatDate(lp.assinadoEm, true) }}.<br />
                        Justificativa: "{{ lp.justificativa }}" ({{ lp.pendentes }} pendência(s) no passo {{ lp.passo }})
                    </template>
                    <template v-else-if="lp.status === 'Recusada'">
                        <b>Liberação recusada</b> por {{ lp.recusadoPor }}: "{{ lp.motivoRecusa }}"
                    </template>
                    <template v-else>Solicitação de liberação cancelada (as não conformidades foram tratadas antes da assinatura).</template>
                </div>
                <Button
                    v-if="lp.status === 'Solicitada'"
                    label="Assinar e liberar"
                    icon="pi pi-pencil"
                    class="acceptButton"
                    @click="$emit('assinarLiberacao', execution)"
                />
            </div>

            <div v-if="planosTransferidos().length" class="banner muted">
                <i class="pi pi-arrow-right"></i>
                <div class="grow">
                    <b>{{ planosTransferidos().length }} não conformidade(s) passaram para o checklist seguinte desta embarcação</b>
                    <div v-for="pl in planosTransferidos()" :key="pl.objectId" class="planRow" @click="$emit('openPlan', pl)">
                        <b class="planoNum">{{ planoLabel(pl) }}</b>
                        <span class="grow">{{ pl.itemLabel }}</span>
                        <Tag :value="pl.status" :severity="statusPlanoSeverity(pl.status)" />
                        <i class="pi pi-angle-right"></i>
                    </div>
                </div>
            </div>

            <!-- Os dois passos lado a lado -->
            <div class="passos">
                <div v-for="p in passos" :key="p.n" class="passoCard" :class="{ locked: !p.dados }">
                    <div class="passoHead">
                        <span class="step">{{ p.n }}</span>
                        <span class="passoTitle">Passo {{ p.n }} — {{ p.nome }}</span>
                        <Tag v-if="p.dados" :value="p.dados.resultado" :severity="resultadoSeverity(p.dados.resultado)" />
                    </div>

                    <template v-if="p.dados">
                        <div class="passoInfo">
                            <span class="infoTitle">Executado por</span><span>{{ p.dados.executadoPor }}</span>
                            <span class="infoTitle">Localidade</span><span>{{ p.dados.localidade }}</span>
                            <span class="infoTitle">Data</span><span>{{ formatDate(p.dados.data, true) }}</span>
                            <span class="infoTitle">NCs já existentes</span><span>{{ p.dados.planosVinculados || 0 }}</span>
                            <span class="infoTitle">Não conformidades</span>
                            <span class="tags">
                                <Tag severity="info" :value="`BAIXA ${p.dados.ncPorCriticidade?.baixa || 0}`" />
                                <Tag severity="warning" :value="`MÉDIA ${p.dados.ncPorCriticidade?.media || 0}`" />
                                <Tag severity="danger" :value="`ALTA ${p.dados.ncPorCriticidade?.alta || 0}`" />
                            </span>
                        </div>
                        <p v-if="p.dados.obs" class="obs">Obs.: {{ p.dados.obs }}</p>

                        <div v-if="planosDoPasso(p.n).length" class="planos">
                            <div class="subTitle">Não conformidades ({{ planosDoPasso(p.n).length }})</div>
                            <div v-for="pl in planosDoPasso(p.n)" :key="pl.objectId" class="planRow" @click="$emit('openPlan', pl)">
                                <Tag :value="criticidadeInfo(pl.criticidade).label" :severity="criticidadeInfo(pl.criticidade).severity" />
                                <b class="planoNum">{{ planoLabel(pl) }}</b>
                                <span class="grow">{{ pl.itemLabel }}</span>
                                <Tag v-if="pl.herdadoDe" value="De checklist anterior" severity="secondary" icon="pi pi-history" />
                                <Tag v-if="prazoInfo(pl)" :value="prazoInfo(pl).texto" :severity="prazoInfo(pl).severity" icon="pi pi-clock" />
                                <Tag :value="pl.status" :severity="statusPlanoSeverity(pl.status)" />
                                <i class="pi pi-angle-right"></i>
                            </div>
                        </div>
                    </template>

                    <!-- Passo 2 ainda não feito -->
                    <div v-else class="lockedBox">
                        <template v-if="estadoPasso2() === 'disponivel'">
                            <i class="pi pi-unlock"></i>
                            <span>Passo 1 concluído. O passo 2 já pode ser realizado.</span>
                            <Button label="Realizar passo 2" icon="pi pi-play" class="acceptButton" @click="$emit('realizarPasso2', execution)" />
                        </template>
                        <template v-else-if="estadoPasso2() === 'dispensado'">
                            <i class="pi pi-info-circle"></i>
                            <span>Não realizado — liberado com pendência pelo gestor.</span>
                        </template>
                        <template v-else>
                            <i class="pi pi-lock"></i>
                            <span>Bloqueado até as não conformidades ALTA/MÉDIA do passo 1 serem tratadas.</span>
                        </template>
                    </div>
                </div>
            </div>

            <!-- Comparação item a item -->
            <div class="card">
                <div class="subTitle">Respostas</div>
                <div class="cmpTable">
                    <div class="cmpRow cmpHead">
                        <span>Item</span>
                        <span>Passo 1 — Chegada</span>
                        <span>Passo 2 — Saída</span>
                    </div>
                    <div v-for="(row, i) in comparacao" :key="row.item.id" class="cmpRow">
                        <div class="cmpItem">
                            <span class="itemIndex">{{ i + 1 }}</span>
                            <div>
                                <div>{{ row.item.label }}</div>
                                <Tag
                                    v-if="isAvaliado(row.item.tipo)"
                                    :value="criticidadeInfo(row.item.criticidade).label"
                                    :severity="criticidadeInfo(row.item.criticidade).severity"
                                    class="smallTag"
                                />
                            </div>
                        </div>
                        <div v-for="(r, k) in [row.p1, row.p2]" :key="k" class="cmpCell" :class="{ nc: r?.naoConforme, ncAlta: r?.naoConforme && r?.criticidade === 'alta' }">
                            <template v-if="r">
                                <strong>{{ valorLegivel(r) }}</strong>
                                <Tag v-if="r.planoId" :value="`Plano ${planoLabel(r)}`" severity="secondary" class="smallTag" />
                                <i v-if="r.naoConforme" class="pi pi-exclamation-triangle ncIcon"></i>
                                <div v-if="r.obs" class="cellObs">{{ r.obs }}</div>
                                <EvidenceGallery v-if="r.evidencias?.length" :files="r.evidencias" />
                            </template>
                            <span v-else class="hint"><i class="pi pi-lock"></i> —</span>
                        </div>
                    </div>
                </div>
            </div>

            <details v-if="execution.historico?.length" class="historico">
                <summary>Histórico ({{ execution.historico.length }})</summary>
                <div v-for="(h, i) in execution.historico" :key="i" class="histRow">
                    <span class="hint">{{ formatDate(h.em, true) }}</span> — <b>{{ h.por }}</b>: {{ h.acao }}
                </div>
            </details>
        </div>
    </Dialog>
</template>

<style scoped>
.view {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.topBar {
    display: flex;
    align-items: center;
    gap: 24px;
    flex-wrap: wrap;
}
.infoBlock {
    display: flex;
    flex-direction: column;
    gap: 4px;
}
.infoTitle {
    color: gray;
    font-size: 0.85rem;
}
.infoAnswer {
    font-weight: bolder;
}
.grow {
    flex: 1;
}
.banner {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 12px 14px;
    border-radius: 8px;
}
.banner.warning { background: #fffbeb; color: #92400e; }
.banner.info { background: #eff6ff; color: #1e40af; }
.banner.danger { background: #fef2f2; color: #991b1b; }
.banner.muted { background: #f3f4f6; color: #4b5563; }
.passos {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
}
.passoCard {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    box-shadow: 10px 10px 16px -9px rgba(0, 0, 0, 0.15);
}
.passoCard.locked {
    background: #fafafa;
}
.passoHead {
    display: flex;
    align-items: center;
    gap: 10px;
}
.passoTitle {
    font-size: large;
    font-weight: bolder;
    flex: 1;
}
.step,
.itemIndex {
    min-width: 28px;
    height: 28px;
    border-radius: 50%;
    background-color: var(--secondary-color-gc);
    color: var(--primary-color-gc);
    font-weight: bold;
    display: flex;
    align-items: center;
    justify-content: center;
}
.itemIndex {
    min-width: 24px;
    height: 24px;
    font-size: 0.75rem;
}
.passoInfo {
    display: grid;
    grid-template-columns: 140px 1fr;
    gap: 6px 10px;
}
.tags {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
}
.obs {
    margin: 0;
    color: #4b5563;
}
.subTitle {
    font-weight: bolder;
    margin-bottom: 6px;
}
.planRow {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid rgb(235, 235, 235);
    cursor: pointer;
    margin-bottom: 4px;
}
.planRow:hover {
    background: #f5f5f5;
}
.lockedBox {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    text-align: center;
    color: #6b7280;
    min-height: 160px;
}
.lockedBox .pi {
    font-size: 2rem;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
}
.cmpTable {
    display: flex;
    flex-direction: column;
}
.cmpRow {
    display: grid;
    grid-template-columns: 1.2fr 1fr 1fr;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid rgb(240, 240, 240);
}
.cmpHead {
    font-weight: bold;
    color: gray;
}
.cmpItem {
    display: flex;
    gap: 8px;
}
.smallTag {
    font-size: 0.65rem;
    margin-top: 4px;
}
.cmpCell {
    border-radius: 6px;
    padding: 6px 8px;
}
.cmpCell.nc { background: #fffbeb; }
.cmpCell.ncAlta { background: #fef2f2; }
.cellObs {
    font-size: 0.85rem;
    color: #4b5563;
}
.ncIcon {
    color: #dc2626;
    margin-left: 6px;
}
.planoNum {
    font-family: monospace;
}
.hint {
    color: gray;
}
.historico summary {
    cursor: pointer;
    color: gray;
}
.histRow {
    font-size: 0.85rem;
    padding: 3px 0;
}
.acceptButton {
    background-color: var(--secondary-color-gc);
    border: none;
    color: var(--primary-color-gc);
    font-weight: bold;
}
.pdfButton {
    background: #fff;
    border: 1px solid var(--primary-color-gc);
    color: var(--primary-color-gc);
    font-weight: bold;
}
.warnButton {
    background: #fff;
    border: 1px solid #d97706;
    color: #b45309;
    font-weight: bold;
}
@media (max-width: 900px) {
    .passos { grid-template-columns: 1fr; }
    .cmpRow { grid-template-columns: 1fr; }
    .cmpHead { display: none; }
}
</style>
