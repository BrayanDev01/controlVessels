<script>
import { apiError, callFunction, update, uploadFile } from '../../services/checklistApi.js';
import {
    STATUS_PLANO,
    bloqueiaCriticidade,
    criticidadeInfo,
    planoLabel,
    prazoInfo,
    formatDate,
    isQualidade,
    statusPlanoSeverity,
} from '../../utils/checklistUtils.js';
import EvidenceGallery from './EvidenceGallery.vue';

export default {
    components: { EvidenceGallery },
    props: {
        visible: Boolean,
        plan: { type: Object, default: null },
    },
    emits: ['update:visible', 'reGet'],
    data() {
        return {
            userInfos: JSON.parse(localStorage.getItem('loggedUser')),
            form: null,
            saving: false,
            uploading: false,
            reprovando: false,
            motivo: '',
        };
    },
    computed: {
        editavel() {
            return [STATUS_PLANO.ABERTO, STATUS_PLANO.REPROVADO].includes(this.form?.status);
        },
        podeAvaliar() {
            return this.form?.status === STATUS_PLANO.AGUARDANDO && isQualidade(this.userInfos);
        },
    },
    watch: {
        visible(v) {
            if (!v || !this.plan) return;
            const p = JSON.parse(JSON.stringify(this.plan));
            this.form = { ...p, evidenciaAntes: p.evidenciaAntes || [], evidenciaDepois: p.evidenciaDepois || [], comentarioDepois: p.comentarioDepois || '' };
            this.reprovando = false;
            this.motivo = '';
        },
    },
    methods: {
        bloqueiaCriticidade,
        criticidadeInfo,
        planoLabel,
        prazoInfo,
        formatDate,
        statusPlanoSeverity,
        async onUpload(event) {
            this.uploading = true;
            try {
                for (const file of event.files) this.form.evidenciaDepois.push(await uploadFile(file));
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error, 'Falha ao enviar foto'), life: 4000 });
            } finally {
                this.uploading = false;
            }
        },
        async salvarRascunho() {
            this.saving = true;
            try {
                await update('ChecklistActionPlan', this.form.objectId, {
                    evidenciaDepois: this.form.evidenciaDepois,
                    comentarioDepois: this.form.comentarioDepois.trim(),
                });
                this.$toast.add({ severity: 'success', summary: 'Salvo', detail: 'Rascunho salvo', life: 2500 });
                this.$emit('reGet');
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 4000 });
            } finally {
                this.saving = false;
            }
        },
        async enviarAprovacao() {
            if (!this.form.evidenciaDepois.length) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Anexe ao menos uma foto do DEPOIS.', life: 4000 });
                return;
            }
            this.saving = true;
            try {
                const res = await callFunction('checklistEnviarPlanoAprovacao', {
                    planId: this.form.objectId,
                    comentarioDepois: this.form.comentarioDepois,
                    evidenciaDepois: this.form.evidenciaDepois,
                });
                this.$toast.add({
                    severity: res.emailEnviado ? 'success' : 'warn',
                    summary: 'Não conformidade tratada',
                    detail:
                        (res.execucaoStatus === 'Aguardando passo 2' ? 'Passo 2 liberado. ' : res.execucaoStatus === 'Liberado' ? 'Checklist liberado. ' : '') +
                        (res.emailEnviado
                            ? 'A Qualidade foi avisada por e-mail para aprovar.'
                            : 'O e-mail para a Qualidade não foi disparado (verifique os e-mails da Qualidade e o SMTP).'),
                    life: 5000,
                });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 5000 });
            } finally {
                this.saving = false;
            }
        },
        async avaliar(aprovar) {
            if (!aprovar && !this.motivo.trim()) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Informe o motivo da reprovação.', life: 4000 });
                return;
            }
            this.saving = true;
            try {
                const res = await callFunction('checklistAvaliarPlano', {
                    planId: this.form.objectId,
                    aprovar,
                    motivo: this.motivo.trim(),
                });
                let detail = aprovar ? 'Não conformidade aprovada.' : 'Não conformidade reprovada e devolvida para tratamento.';
                if (res.execucaoStatus === 'Aguardando passo 2') detail += ' Passo 2 liberado.';
                if (res.execucaoStatus === 'Liberado') detail += ' Checklist liberado.';
                this.$toast.add({ severity: aprovar ? 'success' : 'warn', summary: 'Avaliação registrada', detail, life: 5000 });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 5000 });
            } finally {
                this.saving = false;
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
        :header="form ? `Não Conformidade ${planoLabel(form)}` : 'Não Conformidade'"
        :style="{ width: '70vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div v-if="form" class="plan">
            <div class="infoSideMap">
                <div class="infoBlock">
                    <span class="infoTitle">Objeto</span>
                    <span class="infoAnswer">{{ form.objeto }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Checklist</span>
                    <span class="infoAnswer">{{ form.checklistName }} — Passo {{ form.passo }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Item</span>
                    <span class="infoAnswer">{{ form.itemLabel }} ({{ form.respostaDada }})</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Criticidade</span>
                    <Tag :value="criticidadeInfo(form.criticidade).label" :severity="criticidadeInfo(form.criticidade).severity" />
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Status</span>
                    <Tag :value="form.status" :severity="statusPlanoSeverity(form.status)" />
                </div>
            </div>

            <!-- Prazo: BAIXA não bloqueia, mas tem 120 dias para ser resolvido -->
            <div v-if="prazoInfo(form)" class="banner" :class="prazoInfo(form).severity === 'danger' ? 'danger' : prazoInfo(form).severity === 'success' ? 'success' : 'warning'">
                <i class="pi" :class="bloqueiaCriticidade(form.criticidade) ? 'pi-ban' : 'pi-clock'"></i>
                <div v-if="bloqueiaCriticidade(form.criticidade)">
                    <b>Bloqueia a embarcação</b> (criticidade {{ criticidadeInfo(form.criticidade).label }}) até ser tratada (foto do depois enviada). A aprovação da Qualidade vem depois e não trava a embarcação.
                </div>
                <div v-else>
                    <b>Prazo para resolver: {{ formatDate(form.prazo) }}</b> — {{ prazoInfo(form).texto }}.
                    Criticidade BAIXA: não bloqueia a embarcação.
                </div>
            </div>

            <div v-if="form.herdadoDe" class="banner warning">
                <i class="pi pi-history"></i>
                <div>
                    <b>NC de um checklist anterior:</b> o problema continuava em aberto e a NC foi vinculada
                    ao checklist de {{ formatDate(form.herdadoEm, true) }}, sem abrir outra.
                    <template v-if="form.reincidencias?.length"> Reincidiu {{ form.reincidencias.length }} vez(es) desde então.</template>
                </div>
            </div>
            <div v-if="form.status === 'Reprovado'" class="banner danger">
                <i class="pi pi-times-circle"></i>
                <div><b>Reprovado pela Qualidade:</b> {{ form.motivoReprovacao }}</div>
            </div>
            <div v-if="form.status === 'Aprovado'" class="banner success">
                <i class="pi pi-check-circle"></i>
                <div>Aprovado por <b>{{ form.aprovadoPor }}</b> em {{ formatDate(form.aprovadoEm, true) }}</div>
            </div>

            <div class="grid2">
                <section class="card before">
                    <div class="stepTitle">ANTES</div>
                    <div class="field">
                        <span class="infoTitle">Descrição do problema</span>
                        <p class="desc">{{ form.descricaoProblema || '—' }}</p>
                    </div>
                    <EvidenceGallery :files="form.evidenciaAntes" />
                </section>

                <section class="card after">
                    <div class="stepTitle">DEPOIS</div>
                    <div class="field">
                        <span class="infoTitle">O que foi feito (opcional)</span>
                        <Textarea v-if="editavel" v-model="form.comentarioDepois" rows="2" autoResize />
                        <p v-else class="desc">{{ form.comentarioDepois || '—' }}</p>
                    </div>
                    <div v-if="editavel" class="inline">
                        <FileUpload
                            mode="basic"
                            :auto="true"
                            customUpload
                            multiple
                            accept="image/*"
                            :maxFileSize="15000000"
                            chooseLabel="Foto do depois *"
                            :disabled="uploading"
                            @uploader="onUpload"
                        />
                        <i v-if="uploading" class="pi pi-spin pi-spinner"></i>
                    </div>
                    <EvidenceGallery :files="form.evidenciaDepois" :removable="editavel" @remove="form.evidenciaDepois.splice($event, 1)" />
                </section>
            </div>

            <section v-if="podeAvaliar && reprovando" class="card">
                <div class="field">
                    <label>Motivo da reprovação *</label>
                    <Textarea v-model="motivo" rows="2" autoResize />
                </div>
            </section>

            <div v-if="form.status === 'Aguardando aprovação' && !podeAvaliar" class="banner warning">
                <i class="pi pi-clock"></i>
                <div>Tratada por {{ form.enviadoPor }} em {{ formatDate(form.enviadoEm, true) }} — aguardando aprovação da Qualidade (não bloqueia a embarcação).</div>
            </div>

            <details v-if="form.historico?.length" class="historico">
                <summary>Histórico ({{ form.historico.length }})</summary>
                <div v-for="(h, i) in form.historico" :key="i" class="histRow">
                    <span class="hint">{{ formatDate(h.em, true) }}</span> — <b>{{ h.por }}</b>: {{ h.acao }}
                </div>
            </details>
        </div>

        <template #footer>
            <Button label="Fechar" class="rejectButton" @click="close" />
            <template v-if="editavel">
                <Button label="Salvar rascunho" icon="pi pi-save" class="rejectButton" :loading="saving" @click="salvarRascunho" />
                <Button label="Marcar como tratada" icon="pi pi-check-square" class="acceptButton" :loading="saving" @click="enviarAprovacao" />
            </template>
            <template v-if="podeAvaliar">
                <Button
                    v-if="!reprovando"
                    label="Reprovar"
                    icon="pi pi-times"
                    class="dangerOutline"
                    @click="reprovando = true"
                />
                <Button
                    v-else
                    label="Confirmar reprovação"
                    icon="pi pi-times"
                    class="dangerButton"
                    :loading="saving"
                    @click="avaliar(false)"
                />
                <Button label="Aprovar" icon="pi pi-check" class="acceptButton" :loading="saving" @click="avaliar(true)" />
            </template>
        </template>
    </Dialog>
</template>

<style scoped>
.plan {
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
    gap: 24px;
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
}
.banner {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 14px;
    border-radius: 8px;
}
.banner.danger { background: #fef2f2; color: #991b1b; }
.banner.success { background: #f0fdf4; color: #166534; }
.banner.warning { background: #fffbeb; color: #92400e; }
.grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.card.before { border-top: 6px solid #ef4444; }
.card.after { border-top: 6px solid #22c55e; }
.stepTitle {
    font-size: large;
    font-weight: bolder;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.desc {
    margin: 0;
    white-space: pre-wrap;
}
.inline {
    display: flex;
    align-items: center;
    gap: 8px;
}
.historico summary {
    cursor: pointer;
    color: gray;
}
.histRow {
    font-size: 0.85rem;
    padding: 3px 0;
}
.hint {
    color: gray;
}
.acceptButton {
    background-color: var(--secondary-color-gc);
    border: none;
    color: var(--primary-color-gc);
    font-weight: bold;
}
.rejectButton {
    background-color: var(--white-gc);
    border: 1px solid var(--primary-color-gc);
    color: var(--primary-color-gc);
}
.dangerButton {
    background-color: #dc2626;
    border: none;
    color: white;
    font-weight: bold;
}
.dangerOutline {
    background: #fff;
    border: 1px solid #dc2626;
    color: #dc2626;
}
@media (max-width: 800px) {
    .grid2 { grid-template-columns: 1fr; }
}
</style>
