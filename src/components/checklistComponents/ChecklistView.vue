<script>
import { list, pointer } from '../../services/checklistApi.js';
import {
    criticidadeInfo,
    formatDate,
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
    emits: ['update:visible', 'openPlan'],
    data() {
        return { planos: [], loadingPlanos: false };
    },
    watch: {
        visible(v) {
            if (v && this.execution) this.getPlanos();
        },
    },
    methods: {
        criticidadeInfo,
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
                    where: JSON.stringify({ execution: pointer('ChecklistExecution', this.execution.objectId) }),
                    order: 'createdAt',
                });
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingPlanos = false;
            }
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
        :style="{ width: '75vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div v-if="execution" class="view">
            <div class="infoSideMap">
                <div class="infoBlock">
                    <span class="infoTitle">Executado por</span>
                    <span class="infoAnswer">{{ execution.executadoPor }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Data</span>
                    <span class="infoAnswer">{{ formatDate(execution.dataExecucao, true) }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Pontuação</span>
                    <span class="infoAnswer">{{ execution.pontuacao }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Resultado</span>
                    <Tag :value="execution.resultado" :severity="resultadoSeverity(execution.resultado)" />
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Status</span>
                    <Tag :value="execution.status" :severity="statusSeverity(execution.status)" />
                </div>
                <div class="infoBlock" v-if="execution.dataLiberacao">
                    <span class="infoTitle">Liberado em</span>
                    <span class="infoAnswer">{{ formatDate(execution.dataLiberacao, true) }}</span>
                </div>
            </div>

            <!-- Planos de ação vinculados -->
            <div v-if="planos.length" class="card">
                <div class="titleForm">Planos de ação ({{ planos.length }})</div>
                <div v-for="p in planos" :key="p.objectId" class="planRow" @click="$emit('openPlan', p)">
                    <Tag :value="criticidadeInfo(p.criticidade).label" :severity="criticidadeInfo(p.criticidade).severity" />
                    <span class="grow">{{ p.itemLabel }}</span>
                    <span class="hint">{{ p.responsavel || 'Sem responsável' }}</span>
                    <Tag :value="p.status" :severity="statusPlanoSeverity(p.status)" />
                    <i class="pi pi-angle-right"></i>
                </div>
            </div>

            <div class="card">
                <div class="titleForm">Respostas</div>
                <div
                    v-for="(r, i) in execution.respostas"
                    :key="r.id"
                    class="answerRow"
                    :class="{ nc: r.naoConforme, ncCritico: r.naoConforme && r.criticidade === 'critico' }"
                >
                    <div class="answerHead">
                        <span class="itemIndex">{{ i + 1 }}</span>
                        <span class="grow">{{ r.label }}</span>
                        <Tag
                            v-if="isAvaliado(r.tipo)"
                            :value="criticidadeInfo(r.criticidade).label"
                            :severity="criticidadeInfo(r.criticidade).severity"
                        />
                        <strong class="answerValue">{{ valorLegivel(r) }}</strong>
                        <i v-if="r.naoConforme" class="pi pi-exclamation-triangle ncIcon"></i>
                    </div>
                    <EvidenceGallery v-if="r.tipo === 'foto' && r.valor?.length" :files="r.valor" />
                    <div v-if="r.naoConforme" class="ncDetail">
                        <span v-if="r.obs"><b>Descrição:</b> {{ r.obs }}</span>
                        <EvidenceGallery v-if="r.evidencias?.length" :files="r.evidencias" />
                    </div>
                </div>
            </div>

            <div v-if="execution.obs" class="card">
                <div class="titleForm">Observações gerais</div>
                <p>{{ execution.obs }}</p>
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.view {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.infoSideMap {
    box-shadow: 10px 10px 16px -9px rgba(0, 0, 0, 0.2);
    border-radius: 10px;
    border: 1px solid rgb(230, 230, 230);
    display: flex;
    flex-wrap: wrap;
    gap: 28px;
    padding: 16px;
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
    font-size: larger;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.titleForm {
    font-size: large;
    font-weight: bolder;
    margin-bottom: 4px;
}
.planRow {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid rgb(235, 235, 235);
    cursor: pointer;
}
.planRow:hover {
    background: #f5f5f5;
}
.answerRow {
    padding: 8px 10px;
    border-radius: 8px;
    border-bottom: 1px solid rgb(240, 240, 240);
}
.answerRow.nc {
    background: #fffbeb;
}
.answerRow.ncCritico {
    background: #fef2f2;
}
.answerHead {
    display: flex;
    align-items: center;
    gap: 10px;
}
.itemIndex {
    min-width: 26px;
    height: 26px;
    border-radius: 50%;
    background-color: var(--secondary-color-gc);
    color: var(--primary-color-gc);
    font-weight: bold;
    font-size: 0.8rem;
    display: flex;
    align-items: center;
    justify-content: center;
}
.grow {
    flex: 1;
}
.answerValue {
    min-width: 120px;
    text-align: right;
}
.ncIcon {
    color: #dc2626;
}
.ncDetail {
    margin: 6px 0 0 36px;
    display: flex;
    flex-direction: column;
    gap: 4px;
}
.hint {
    color: gray;
}
</style>
