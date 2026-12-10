<script>
// Página PÚBLICA (não exige estar logado) para o gestor assinar ou recusar
// a liberação com pendência. A identidade é confirmada com usuário e senha
// do Qualifix no momento de assinar.
import { apiError, callFunction, get, list, pointer } from '../services/checklistApi.js';
import {
    criticidadeInfo,
    formatDate,
    ptCheckbox,
    statusPlanoSeverity,
    statusSeverity,
} from '../utils/checklistUtils.js';
import EvidenceGallery from '../components/checklistComponents/EvidenceGallery.vue';
import Checkbox from 'primevue/checkbox';

export default {
    components: { EvidenceGallery, Checkbox },
    data() {
        return {
            loading: true,
            naoEncontrado: false,
            execution: null,
            pendencias: [],
            username: '',
            password: '',
            ciente: false,
            recusando: false,
            motivo: '',
            saving: false,
            erro: '',
            concluido: null, // 'assinada' | 'recusada'
        };
    },
    computed: {
        lp() {
            return this.execution?.liberacaoPendencia || null;
        },
        aguardando() {
            return this.lp?.status === 'Solicitada' && !this.concluido;
        },
    },
    methods: {
        criticidadeInfo,
        formatDate,
        ptCheckbox,
        statusPlanoSeverity,
        statusSeverity,
        async load() {
            this.loading = true;
            try {
                const id = this.$route.params.id;
                this.execution = await get('ChecklistExecution', id);
                this.pendencias = await list('ChecklistActionPlan', {
                    where: JSON.stringify({ execution: pointer('ChecklistExecution', id), status: { $ne: 'Aprovado' } }),
                    order: 'createdAt',
                });
            } catch (error) {
                console.log(error);
                this.naoEncontrado = true;
            } finally {
                this.loading = false;
            }
        },
        async enviar(acao) {
            this.erro = '';
            if (!this.username.trim() || !this.password) {
                this.erro = 'Informe seu usuário e sua senha do Qualifix.';
                return;
            }
            if (acao === 'assinar' && !this.ciente) {
                this.erro = 'Marque a declaração de responsabilidade para assinar.';
                return;
            }
            if (acao === 'recusar' && !this.motivo.trim()) {
                this.erro = 'Informe o motivo da recusa.';
                return;
            }
            this.saving = true;
            try {
                await callFunction('checklistLiberacaoPublica', {
                    executionId: this.execution.objectId,
                    username: this.username.trim(),
                    password: this.password,
                    acao,
                    motivo: this.motivo.trim(),
                });
                this.concluido = acao === 'assinar' ? 'assinada' : 'recusada';
                await this.load();
            } catch (error) {
                this.erro = apiError(error, 'Não foi possível concluir.');
            } finally {
                this.password = '';
                this.saving = false;
            }
        },
    },
    mounted() {
        document.title = 'Assinatura de liberação | Qualifix';
        this.load();
    },
};
</script>

<template>
    <div class="page">
        <div class="card">
            <div class="brand">
                <img src="../assets/qualifix_black.png" alt="Qualifix" />
                <span>Assinatura de liberação com pendência</span>
            </div>

            <div v-if="loading" class="center"><i class="pi pi-spin pi-spinner" style="font-size: 2rem"></i></div>

            <div v-else-if="naoEncontrado" class="center msg">
                <i class="pi pi-search"></i>
                <b>Solicitação não encontrada.</b>
                <span>Confira se o link do e-mail está completo.</span>
            </div>

            <template v-else>
                <!-- Resumo -->
                <div class="resumo">
                    <div class="info">
                        <span class="k">Embarcação / Objeto</span>
                        <span class="v">{{ execution.objeto }}</span>
                    </div>
                    <div class="info">
                        <span class="k">Checklist</span>
                        <span class="v">{{ execution.templateName }}</span>
                    </div>
                    <div class="info">
                        <span class="k">Status</span>
                        <Tag :value="execution.status" :severity="statusSeverity(execution.status)" />
                    </div>
                </div>

                <div v-if="lp" class="solicitacao">
                    <div class="grid">
                        <span class="k">Solicitado por</span>
                        <span>{{ lp.solicitadoPor }} em {{ formatDate(lp.solicitadoEm, true) }}</span>
                        <span class="k">Gestor responsável</span>
                        <span>{{ lp.gestorNome }} ({{ lp.gestorEmail }})</span>
                        <span class="k">Bloqueado no</span>
                        <span>Passo {{ lp.passo }}</span>
                        <span class="k">Justificativa</span>
                        <span class="pre">{{ lp.justificativa }}</span>
                    </div>
                </div>

                <!-- Pendências -->
                <div v-if="pendencias.length" class="pendencias">
                    <div class="subTitle">Pendências em aberto ({{ pendencias.length }})</div>
                    <div v-for="p in pendencias" :key="p.objectId" class="pendRow">
                        <Tag :value="criticidadeInfo(p.criticidade).label" :severity="criticidadeInfo(p.criticidade).severity" />
                        <div class="grow">
                            <b>{{ p.itemLabel }}</b>
                            <div class="hint">{{ p.descricaoProblema || p.respostaDada }}</div>
                        </div>
                        <Tag :value="p.status" :severity="statusPlanoSeverity(p.status)" />
                        <EvidenceGallery v-if="p.evidenciaAntes?.length" :files="p.evidenciaAntes.slice(0, 2)" />
                    </div>
                </div>

                <!-- Resultado / situação -->
                <div v-if="lp?.status === 'Assinada'" class="banner success">
                    <i class="pi pi-check-circle"></i>
                    <div>
                        <b>Liberado pelo Gestor</b> — assinado por {{ lp.assinadoPor }} em {{ formatDate(lp.assinadoEm, true) }}.
                        A embarcação está liberada para sair com as pendências acima.
                    </div>
                </div>
                <div v-else-if="lp?.status === 'Recusada'" class="banner danger">
                    <i class="pi pi-times-circle"></i>
                    <div><b>Liberação recusada</b> por {{ lp.recusadoPor }}: "{{ lp.motivoRecusa }}"</div>
                </div>
                <div v-else-if="lp?.status === 'Cancelada'" class="banner muted">
                    <i class="pi pi-info-circle"></i>
                    <div>Esta solicitação foi cancelada: as não conformidades foram tratadas antes da assinatura.</div>
                </div>
                <div v-else-if="!lp" class="banner muted">
                    <i class="pi pi-info-circle"></i>
                    <div>Não há solicitação de liberação com pendência para este checklist.</div>
                </div>

                <!-- Formulário de assinatura -->
                <div v-if="aguardando" class="form">
                    <div class="subTitle">Confirme sua identidade</div>
                    <div class="grid2">
                        <div class="field">
                            <label for="assUser">Usuário ou e-mail</label>
                            <InputText id="assUser" v-model="username" autocomplete="username" />
                        </div>
                        <div class="field">
                            <label for="assPass">Senha</label>
                            <Password
                                v-model="password"
                                inputId="assPass"
                                toggleMask
                                :feedback="false"
                                :pt="{ root: { style: 'width: 100%' }, input: { root: { style: 'width: 100%' } } }"
                                @keyup.enter="enviar(recusando ? 'recusar' : 'assinar')"
                            />
                        </div>
                    </div>

                    <div v-if="!recusando" class="inline">
                        <Checkbox v-model="ciente" :binary="true" inputId="assCiente" :pt="ptCheckbox(ciente)" />
                        <label for="assCiente">
                            Declaro que assumo a responsabilidade pela saída de <b>{{ execution.objeto }}</b>
                            com as pendências em aberto listadas acima.
                        </label>
                    </div>
                    <div v-else class="field">
                        <label for="assMotivo">Motivo da recusa</label>
                        <Textarea id="assMotivo" v-model="motivo" rows="3" autoResize />
                    </div>

                    <div v-if="erro" class="banner danger small"><i class="pi pi-exclamation-circle"></i><div>{{ erro }}</div></div>

                    <div class="actions">
                        <template v-if="!recusando">
                            <Button label="Recusar" icon="pi pi-times" class="dangerOutline" :disabled="saving" @click="recusando = true; erro = ''" />
                            <Button label="Assinar e liberar" icon="pi pi-pencil" class="acceptButton" :loading="saving" @click="enviar('assinar')" />
                        </template>
                        <template v-else>
                            <Button label="Voltar" class="rejectButton" :disabled="saving" @click="recusando = false; erro = ''" />
                            <Button label="Confirmar recusa" icon="pi pi-times" class="dangerButton" :loading="saving" @click="enviar('recusar')" />
                        </template>
                    </div>
                </div>

                <div class="footer">
                    <router-link to="/checklists">Abrir o Qualifix</router-link>
                </div>
            </template>
        </div>
    </div>
</template>

<style scoped>
.page {
    min-height: 100dvh;
    width: 100%;
    background-color: var(--primary-color-gc);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: 40px 16px;
    box-sizing: border-box;
}
.card {
    background: var(--white-gc);
    width: 100%;
    max-width: 760px;
    border-radius: 12px;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    box-shadow: 10px 10px 16px -9px rgba(0, 0, 0, 0.41);
}
.brand {
    display: flex;
    align-items: center;
    gap: 14px;
    border-bottom: 1px solid rgb(230, 230, 230);
    padding-bottom: 14px;
    font-weight: bold;
    font-size: 1.1rem;
}
.brand img {
    height: 44px;
}
.center {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 30px 0;
}
.msg .pi {
    font-size: 2rem;
    color: gray;
}
.resumo {
    display: flex;
    flex-wrap: wrap;
    gap: 28px;
}
.info {
    display: flex;
    flex-direction: column;
    gap: 4px;
}
.k {
    color: gray;
    font-size: 0.85rem;
}
.v {
    font-weight: bolder;
}
.solicitacao {
    background: #f7f7f7;
    border-radius: 8px;
    padding: 12px;
}
.grid {
    display: grid;
    grid-template-columns: 150px 1fr;
    gap: 6px 12px;
}
.pre {
    white-space: pre-wrap;
}
.subTitle {
    font-weight: bolder;
    margin-bottom: 6px;
}
.pendencias {
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.pendRow {
    display: flex;
    align-items: center;
    gap: 10px;
    border: 1px solid #fecaca;
    background: #fef2f2;
    border-radius: 8px;
    padding: 8px 10px;
}
.grow {
    flex: 1;
}
.hint {
    color: gray;
    font-size: 0.85rem;
}
.banner {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 12px 14px;
    border-radius: 8px;
}
.banner.small {
    padding: 8px 12px;
}
.banner.success { background: #f0fdf4; color: #166534; }
.banner.danger { background: #fef2f2; color: #991b1b; }
.banner.muted { background: #f3f4f6; color: #4b5563; }
.form {
    border-top: 1px solid rgb(230, 230, 230);
    padding-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.inline {
    display: flex;
    align-items: flex-start;
    gap: 10px;
}
.actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
}
.footer {
    text-align: center;
    font-size: 0.85rem;
}
.acceptButton {
    background-color: var(--secondary-color-gc);
    color: var(--primary-color-gc);
    border: none;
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
@media (max-width: 600px) {
    .grid, .grid2 { grid-template-columns: 1fr; }
    .pendRow { flex-wrap: wrap; }
}
</style>
