<script>
import MenuBar from '../components/MenuBar.vue';
import ChecklistTemplateBuilder from '../components/checklistComponents/ChecklistTemplateBuilder.vue';
import ChecklistFill from '../components/checklistComponents/ChecklistFill.vue';
import ChecklistView from '../components/checklistComponents/ChecklistView.vue';
import ActionPlanModal from '../components/checklistComponents/ActionPlanModal.vue';
import LiberacaoPendenciaDialog from '../components/checklistComponents/LiberacaoPendenciaDialog.vue';
import CadastrosChecklist from '../components/checklistComponents/CadastrosChecklist.vue';
import { imprimirRelatorio, montarRelatorioHtml } from '../utils/checklistRelatorio.js';
import { FilterMatchMode } from 'primevue/api';
import SelectButton from 'primevue/selectbutton';
import { apiError, callFunction, count, get, list, pointer, remove, update } from '../services/checklistApi.js';
import {
    STATUS_EXEC,
    STATUS_PLANO,
    criticidadeInfo,
    isLiberadoGestor,
    planoLabel,
    prazoInfo,
    formatDate,
    isBloqueado,
    isQualidade,
    resultadoSeverity,
    statusPlanoSeverity,
    statusSeverity,
    tipoAvaliado,
} from '../utils/checklistUtils.js';

export default {
    components: {
        MenuBar,
        ChecklistTemplateBuilder,
        ChecklistFill,
        ChecklistView,
        ActionPlanModal,
        LiberacaoPendenciaDialog,
        CadastrosChecklist,
        SelectButton,
    },
    data() {
        return {
            userInfos: JSON.parse(localStorage.getItem('loggedUser')),
            activeTab: 0,

            templates: [],
            executions: [],
            actionPlans: [],
            loadingTemplates: true,
            loadingExecutions: true,
            loadingPlans: true,

            filtroPlano: 'Pendentes',
            opcoesFiltroPlano: ['Pendentes', 'Aguardando aprovação', 'Aprovadas', 'Todas'],

            filtersTemplates: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },
            filtersExecutions: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },
            filtersPlans: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },

            showBuilder: false,
            templateForEdit: null,
            showFill: false,
            fillPasso: 1,
            fillTemplate: null,
            fillExecution: null,
            showView: false,
            executionForView: null,
            showActionPlan: false,
            planForEdit: null,
            showLiberacao: false,
            showExportar: false,
            exportExecution: null,
            exportando: false,
            liberacaoMode: 'solicitar',
            liberacaoExecution: null,
        };
    },
    computed: {
        canManage() {
            return isQualidade(this.userInfos);
        },
        templatesVisiveis() {
            return this.canManage ? this.templates : this.templates.filter((t) => t.ativo !== false);
        },
        planosFiltrados() {
            switch (this.filtroPlano) {
                case 'Pendentes':
                    return this.actionPlans.filter((p) => p.status !== STATUS_PLANO.APROVADO);
                case 'Aguardando aprovação':
                    return this.actionPlans.filter((p) => p.status === STATUS_PLANO.AGUARDANDO);
                case 'Aprovadas':
                    return this.actionPlans.filter((p) => p.status === STATUS_PLANO.APROVADO);
                default:
                    return this.actionPlans;
            }
        },
        kpis() {
            return {
                bloqueados: this.executions.filter((e) => isBloqueado(e.status)).length,
                aguardandoP2: this.executions.filter((e) => e.status === STATUS_EXEC.AG_P2).length,
                emTratamento: this.actionPlans.filter((p) => [STATUS_PLANO.ABERTO, STATUS_PLANO.REPROVADO].includes(p.status)).length,
                aguardandoAprovacao: this.actionPlans.filter((p) => p.status === STATUS_PLANO.AGUARDANDO).length,
                aguardandoGestor: this.executions.filter((e) => e.liberacaoPendencia?.status === 'Solicitada').length,
                prazosVencidos: this.actionPlans.filter((p) => prazoInfo(p)?.vencido).length,
            };
        },
    },
    methods: {
        planoLabel,
        prazoInfo,
        formatDate,
        resultadoSeverity,
        statusSeverity,
        statusPlanoSeverity,
        criticidadeInfo,
        isBloqueado,

        loadAll() {
            this.getTemplates();
            this.getExecutions();
            this.getActionPlans();
        },
        async getTemplates() {
            this.loadingTemplates = true;
            try {
                this.templates = await list('ChecklistTemplate', { order: 'name' });
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingTemplates = false;
            }
        },
        async getExecutions() {
            this.loadingExecutions = true;
            try {
                this.executions = await list('ChecklistExecution', { order: '-updatedAt' });
                // mantém o detalhe aberto atualizado
                if (this.executionForView) {
                    this.executionForView = this.executions.find((e) => e.objectId === this.executionForView.objectId) || this.executionForView;
                }
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingExecutions = false;
            }
        },
        async getActionPlans() {
            this.loadingPlans = true;
            try {
                this.actionPlans = await list('ChecklistActionPlan', { include: 'execution' });
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingPlans = false;
            }
        },
        /** localidade e data/hora do passo em que a NC foi aberta (registros antigos: busca no checklist) */
        localidadeNC(p) {
            return p.localidade || p.execution?.[`passo${p.passo || 1}`]?.localidade || '-';
        },
        dataChecklistNC(p) {
            return p.dataChecklist || p.execution?.[`passo${p.passo || 1}`]?.data || p.createdAt;
        },
        // ---------- Relatório em PDF ----------
        abrirExportar(e) {
            this.exportExecution = e;
            this.showExportar = true;
        },
        async exportarPdf(comImagens) {
            const e = this.exportExecution;
            this.exportando = true;
            try {
                // NCs do checklist (inclusive as que passaram para um checklist seguinte)
                const planos = await list('ChecklistActionPlan', {
                    where: JSON.stringify({
                        $or: [{ execution: pointer('ChecklistExecution', e.objectId) }, { execucoesAnteriores: e.objectId }],
                    }),
                    order: 'createdAt',
                });
                const html = montarRelatorioHtml(e, planos, { comImagens, usuario: this.userInfos });
                this.showExportar = false;
                await imprimirRelatorio(html);
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error, 'Não foi possível gerar o relatório'), life: 4000 });
            } finally {
                this.exportando = false;
            }
        },
        reloadExecAndPlans() {
            this.getExecutions();
            this.getActionPlans();
        },

        // ---------- Modelos ----------
        newTemplate() {
            this.templateForEdit = null;
            this.showBuilder = true;
        },
        editTemplate(t) {
            this.templateForEdit = t;
            this.showBuilder = true;
        },
        async toggleAtivo(t) {
            try {
                await update('ChecklistTemplate', t.objectId, { ativo: t.ativo === false });
                this.getTemplates();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 3000 });
            }
        },
        async deleteTemplate(t) {
            try {
                const usados = await count('ChecklistExecution', { template: pointer('ChecklistTemplate', t.objectId) });
                if (usados > 0) {
                    this.$toast.add({
                        severity: 'warn',
                        summary: 'Não é possível excluir',
                        detail: `Este checklist já foi usado ${usados} vez(es). Desative-o em vez de excluir.`,
                        life: 5000,
                    });
                    return;
                }
                if (!window.confirm(`Excluir o checklist "${t.name}"?`)) return;
                await remove('ChecklistTemplate', t.objectId);
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Checklist excluído', life: 3000 });
                this.getTemplates();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 3000 });
            }
        },
        qtdAlta(t) {
            return (t.items || []).filter((i) => tipoAvaliado(i.tipo) && criticidadeInfo(i.criticidade).value === 'alta').length;
        },
        nomesObjetos(t) {
            if (t.objetos?.length) return t.objetos.map((o) => o.nome);
            return t.objeto ? [t.objeto] : [];
        },

        // ---------- Realizar passos ----------
        iniciarPasso1(t) {
            if (!t.objetos?.length) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Edite o checklist e selecione as embarcações/objetos.', life: 4500 });
                return;
            }
            this.fillPasso = 1;
            this.fillTemplate = t;
            this.fillExecution = null;
            this.showFill = true;
        },
        iniciarPasso2(e) {
            this.fillPasso = 2;
            this.fillTemplate = this.templates.find((t) => t.objectId === e.template?.objectId) || null;
            this.fillExecution = e;
            this.showView = false;
            this.showFill = true;
        },
        async onPassoSaved(res) {
            await Promise.all([this.getExecutions(), this.getActionPlans()]);
            this.activeTab = 1;
            const exec = this.executions.find((e) => e.objectId === res.executionId);
            if (exec) this.openExecution(exec);
        },

        // ---------- Detalhe / planos / liberação ----------
        openExecution(e) {
            this.executionForView = e.data ?? e;
            this.showView = true;
        },
        openPlan(e) {
            this.planForEdit = e.data ?? e;
            this.showView = false;
            this.showActionPlan = true;
        },
        abrirLiberacao(execution, mode) {
            if (mode === 'assinar') {
                this.$router.push(`/checklists/assinar/${execution.objectId}`);
                return;
            }
            this.liberacaoExecution = execution;
            this.liberacaoMode = mode;
            this.showView = false;
            this.showLiberacao = true;
        },
        passo2Label(e) {
            if (e.passo2) return e.passo2.resultado;
            if (e.status === STATUS_EXEC.AG_P2) return 'Disponível';
            if (isLiberadoGestor(e.status)) return 'Não realizado';
            return 'Bloqueado';
        },
        passo2Severity(e) {
            if (e.passo2) return resultadoSeverity(e.passo2.resultado);
            return e.status === STATUS_EXEC.AG_P2 ? 'warning' : 'secondary';
        },

        // ---------- Exclusões ----------
        async deleteExecution(e) {
            const planos = this.actionPlans.filter((p) => p.execution?.objectId === e.objectId);
            const aviso = planos.length ? `\n\nAs ${planos.length} não conformidade(s) vinculada(s) também serão excluídas.` : '';
            if (!window.confirm(`Excluir o checklist "${e.templateName}" de ${e.objeto}?${aviso}`)) return;
            try {
                const vinculados = await list('ChecklistActionPlan', {
                    where: JSON.stringify({ execution: pointer('ChecklistExecution', e.objectId) }),
                    keys: 'objectId',
                });
                await Promise.all(vinculados.map((p) => remove('ChecklistActionPlan', p.objectId)));
                await remove('ChecklistExecution', e.objectId);
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Checklist realizado excluído', life: 3000 });
                this.reloadExecAndPlans();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 3000 });
            }
        },
        async deletePlan(p) {
            if (!window.confirm(`Excluir a não conformidade ${planoLabel(p)} do item "${p.itemLabel}" (${p.objeto})?`)) return;
            try {
                await remove('ChecklistActionPlan', p.objectId);
                if (p.execution?.objectId) {
                    await callFunction('checklistRecalcularStatus', { executionId: p.execution.objectId });
                }
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Não conformidade excluída', life: 3000 });
                this.reloadExecAndPlans();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 3000 });
            }
        },

        // ---------- Links dos e-mails: /checklists?execucao=ID ou ?plano=ID ----------
        async abrirPorLink() {
            const { execucao, plano } = this.$route?.query || {};
            try {
                if (execucao) {
                    const e = await get('ChecklistExecution', execucao);
                    this.activeTab = 1;
                    if (e.liberacaoPendencia?.status === 'Solicitada') this.abrirLiberacao(e, 'assinar');
                    else this.openExecution(e);
                } else if (plano) {
                    const p = await get('ChecklistActionPlan', plano);
                    this.activeTab = 2;
                    this.openPlan(p);
                }
            } catch (error) {
                console.log(error);
            }
        },
    },
    mounted() {
        this.loadAll();
        this.abrirPorLink();
        document.title = 'Checklists | Controle de Embarcação';
    },
};
</script>

<template>
    <Toast></Toast>
    <div class="main">
        <MenuBar></MenuBar>
        <div class="dataCentral">
            <!-- Indicadores -->
            <div class="kpis">
                <div class="kpi" :class="{ alert: kpis.bloqueados }">
                    <span class="infoTitle">Bloqueados</span>
                    <span class="kpiValue">{{ kpis.bloqueados }}</span>
                </div>
                <div class="kpi" :class="{ warn: kpis.aguardandoP2 }">
                    <span class="infoTitle">Aguardando passo 2</span>
                    <span class="kpiValue">{{ kpis.aguardandoP2 }}</span>
                </div>
                <div class="kpi" :class="{ alert: kpis.emTratamento }">
                    <span class="infoTitle">NCs a tratar</span>
                    <span class="kpiValue">{{ kpis.emTratamento }}</span>
                </div>
                <div class="kpi" :class="{ warn: kpis.aguardandoAprovacao }">
                    <span class="infoTitle">Aguardando Qualidade</span>
                    <span class="kpiValue">{{ kpis.aguardandoAprovacao }}</span>
                </div>
                <div class="kpi" :class="{ alert: kpis.prazosVencidos }">
                    <span class="infoTitle">NCs com prazo vencido</span>
                    <span class="kpiValue">{{ kpis.prazosVencidos }}</span>
                </div>
                <div class="kpi" :class="{ warn: kpis.aguardandoGestor }">
                    <span class="infoTitle">Aguardando gestor</span>
                    <span class="kpiValue">{{ kpis.aguardandoGestor }}</span>
                </div>
            </div>

            <div class="buttonsRow" v-if="canManage">
                <Button
                    style="background-color: var(--secondary-color-gc); color: var(--primary-color-gc); font-weight: bold;"
                    icon="pi pi-plus"
                    label="Criar Checklist"
                    @click="newTemplate"
                ></Button>
                <Button
                    style="background-color: var(--white-gc); color: var(--primary-color-gc); font-weight: bold; border: none;"
                    icon="pi pi-box"
                    label="Embarcações e Localidades"
                    @click="$router.push('/checklists/cadastros')"
                ></Button>
            </div>

            <TabView v-model:activeIndex="activeTab">
                <!-- ================= ABA 1: MODELOS ================= -->
                <TabPanel>
                    <template #header>
                        <i class="pi pi-file-edit tabIcon"></i>
                        <span>Checklists</span>
                    </template>
                    <DataTable
                        :value="templatesVisiveis"
                        :loading="loadingTemplates"
                        dataKey="objectId"
                        v-model:filters="filtersTemplates"
                        :globalFilterFields="['name', 'descricao']"
                        scrollable
                        scrollHeight="600px"
                        removableSort
                        rowHover
                    >
                        <template #header>
                            <div class="tableHeader">
                                <FloatLabel>
                                    <InputText id="searchTpl" v-model="filtersTemplates['global'].value" />
                                    <label for="searchTpl">Pesquisa Global</label>
                                </FloatLabel>
                            </div>
                        </template>
                        <template #empty>
                            <div class="emptyTable"><strong>Nenhum checklist cadastrado</strong></div>
                        </template>
                        <template #loading>
                            <div class="loadingBox"><span class="loader"></span></div>
                        </template>

                        <Column field="name" header="Checklist" sortable></Column>
                        <Column header="Embarcações / Objetos">
                            <template #body="{ data }">
                                <div class="tags">
                                    <Tag v-for="n in nomesObjetos(data)" :key="n" :value="n" severity="info" />
                                    <span v-if="!nomesObjetos(data).length" class="hint">Nenhum</span>
                                </div>
                            </template>
                        </Column>
                        <Column header="Itens" style="width: 80px">
                            <template #body="{ data }">{{ data.items?.length || 0 }}</template>
                        </Column>
                        <Column header="Itens ALTA" style="width: 110px">
                            <template #body="{ data }">
                                <Tag v-if="qtdAlta(data)" severity="danger" :value="qtdAlta(data)" />
                                <span v-else>0</span>
                            </template>
                        </Column>
                        <Column header="Situação" v-if="canManage" style="width: 110px">
                            <template #body="{ data }">
                                <Tag :severity="data.ativo === false ? 'warning' : 'success'" :value="data.ativo === false ? 'Inativo' : 'Ativo'" />
                            </template>
                        </Column>
                        <Column header="Ações" style="width: 260px">
                            <template #body="{ data }">
                                <div class="actions">
                                    <Button
                                        v-if="data.ativo !== false"
                                        icon="pi pi-play"
                                        label="Iniciar passo 1"
                                        size="small"
                                        style="background-color: var(--secondary-color-gc); color: var(--primary-color-gc); border: none; font-weight: bold;"
                                        @click="iniciarPasso1(data)"
                                    />
                                    <template v-if="canManage">
                                        <Button icon="pi pi-pencil" rounded text @click="editTemplate(data)" />
                                        <Button :icon="data.ativo === false ? 'pi pi-eye' : 'pi pi-eye-slash'" rounded text @click="toggleAtivo(data)" />
                                        <Button icon="pi pi-trash" rounded text severity="danger" @click="deleteTemplate(data)" />
                                    </template>
                                </div>
                            </template>
                        </Column>
                    </DataTable>
                </TabPanel>

                <!-- ================= ABA 2: REALIZADOS ================= -->
                <TabPanel>
                    <template #header>
                        <i class="pi pi-check-square tabIcon"></i>
                        <span>Realizados</span>
                    </template>
                    <DataTable
                        :value="executions"
                        :loading="loadingExecutions"
                        dataKey="objectId"
                        v-model:filters="filtersExecutions"
                        :globalFilterFields="['templateName', 'objeto', 'status', 'passo1.executadoPor', 'passo1.localidade']"
                        scrollable
                        scrollHeight="600px"
                        removableSort
                        rowHover
                        :rowClass="() => 'clickableRow'"
                        @row-click="openExecution"
                    >
                        <template #header>
                            <div class="tableHeader">
                                <FloatLabel>
                                    <InputText id="searchExec" v-model="filtersExecutions['global'].value" />
                                    <label for="searchExec">Pesquisa Global</label>
                                </FloatLabel>
                            </div>
                        </template>
                        <template #empty>
                            <div class="emptyTable"><strong>Nenhum checklist realizado</strong></div>
                        </template>
                        <template #loading>
                            <div class="loadingBox"><span class="loader"></span></div>
                        </template>

                        <Column field="dataChegada.iso" header="Chegada" sortable style="width: 140px">
                            <template #body="{ data }">{{ formatDate(data.dataChegada, true) }}</template>
                        </Column>
                        <Column field="objeto" header="Objeto" sortable></Column>
                        <Column field="templateName" header="Checklist" sortable></Column>
                        <Column field="passo1.localidade" header="Localidade"></Column>
                        <Column header="Passo 1">
                            <template #body="{ data }">
                                <Tag v-if="data.passo1" :value="data.passo1.resultado" :severity="resultadoSeverity(data.passo1.resultado)" />
                            </template>
                        </Column>
                        <Column header="Passo 2">
                            <template #body="{ data }">
                                <Tag :value="passo2Label(data)" :severity="passo2Severity(data)" />
                            </template>
                        </Column>
                        <Column field="status" header="Status" sortable>
                            <template #body="{ data }">
                                <div class="tags">
                                    <Tag :value="data.status" :severity="statusSeverity(data.status)" />
                                    <Tag v-if="data.liberacaoPendencia?.status === 'Solicitada'" value="Aguardando gestor" severity="warning" />
                                </div>
                            </template>
                        </Column>
                        <Column header="Ações" style="width: 230px" frozen alignFrozen="right">
                            <template #body="{ data }">
                                <div class="actions">
                                    <Button
                                        v-if="data.status === 'Aguardando passo 2'"
                                        label="Passo 2"
                                        icon="pi pi-play"
                                        size="small"
                                        style="background-color: var(--secondary-color-gc); color: var(--primary-color-gc); border: none; font-weight: bold;"
                                        @click.stop="iniciarPasso2(data)"
                                    />
                                    <Button icon="pi pi-file-pdf" label="PDF" size="small" outlined title="Exportar relatório em PDF" @click.stop="abrirExportar(data)" />
                                    <Button v-if="canManage" icon="pi pi-trash" rounded text severity="danger" @click.stop="deleteExecution(data)" />
                                </div>
                            </template>
                        </Column>
                    </DataTable>
                </TabPanel>

                <!-- ================= ABA 3: NÃO CONFORMIDADES ================= -->
                <TabPanel>
                    <template #header>
                        <i class="pi pi-exclamation-triangle tabIcon"></i>
                        <span>Não Conformidades</span>
                        <Tag v-if="kpis.emTratamento + kpis.aguardandoAprovacao" severity="danger" :value="kpis.emTratamento + kpis.aguardandoAprovacao" style="margin-left: 8px" />
                    </template>
                    <DataTable
                        :value="planosFiltrados"
                        :loading="loadingPlans"
                        dataKey="objectId"
                        v-model:filters="filtersPlans"
                        :globalFilterFields="['numericId', 'checklistName', 'objeto', 'localidade', 'itemLabel', 'status', 'descricaoProblema']"
                        scrollable
                        scrollHeight="600px"
                        removableSort
                        rowHover
                        :rowClass="() => 'clickableRow'"
                        @row-click="openPlan"
                    >
                        <template #header>
                            <div class="tableHeader">
                                <FloatLabel>
                                    <InputText id="searchPlan" v-model="filtersPlans['global'].value" />
                                    <label for="searchPlan">Pesquisa Global</label>
                                </FloatLabel>
                                <SelectButton v-model="filtroPlano" :options="opcoesFiltroPlano" :allowEmpty="false" />
                            </div>
                        </template>
                        <template #empty>
                            <div class="emptyTable"><strong>Nenhuma não conformidade</strong></div>
                        </template>
                        <template #loading>
                            <div class="loadingBox"><span class="loader"></span></div>
                        </template>

                        <Column field="numericId" header="Nº" sortable style="width: 90px">
                            <template #body="{ data }"><b>{{ planoLabel(data) }}</b></template>
                        </Column>
                        <Column field="createdAt" header="Aberto em" sortable style="width: 120px">
                            <template #body="{ data }">{{ formatDate(data.createdAt) }}</template>
                        </Column>
                        <Column field="objeto" header="Objeto" sortable></Column>
                        <Column header="Localidade" sortable sortField="localidade">
                            <template #body="{ data }">{{ localidadeNC(data) }}</template>
                        </Column>
                        <Column header="Data / hora do checklist" sortable sortField="dataChecklist.iso" style="width: 150px">
                            <template #body="{ data }">{{ formatDate(dataChecklistNC(data), true) }}</template>
                        </Column>
                        <Column field="checklistName" header="Checklist" sortable></Column>
                        <Column field="passo" header="Passo" sortable style="width: 90px"></Column>
                        <Column field="itemLabel" header="Item"></Column>
                        <Column field="criticidade" header="Criticidade" sortable>
                            <template #body="{ data }">
                                <Tag :value="criticidadeInfo(data.criticidade).label" :severity="criticidadeInfo(data.criticidade).severity" />
                            </template>
                        </Column>
                        <Column field="prazo.iso" header="Prazo" sortable>
                            <template #body="{ data }">
                                <Tag v-if="prazoInfo(data)" :value="prazoInfo(data).texto" :severity="prazoInfo(data).severity" icon="pi pi-clock" />
                            </template>
                        </Column>
                        <Column header="Fotos">
                            <template #body="{ data }">
                                <span class="hint">Antes: {{ data.evidenciaAntes?.length || 0 }} · Depois: {{ data.evidenciaDepois?.length || 0 }}</span>
                            </template>
                        </Column>
                        <Column field="status" header="Status" sortable>
                            <template #body="{ data }">
                                <Tag :value="data.status" :severity="statusPlanoSeverity(data.status)" />
                            </template>
                        </Column>
                        <Column header="Ações" v-if="canManage" style="width: 80px">
                            <template #body="{ data }">
                                <Button icon="pi pi-trash" rounded text severity="danger" @click.stop="deletePlan(data)" />
                            </template>
                        </Column>
                    </DataTable>
                </TabPanel>

                <!-- ================= ABA 4: CADASTROS ================= -->
                <TabPanel v-if="canManage">
                    <template #header>
                        <i class="pi pi-envelope tabIcon"></i>
                        <span>E-mails</span>
                    </template>
                    <CadastrosChecklist />
                </TabPanel>
            </TabView>
        </div>

        <ChecklistTemplateBuilder v-model:visible="showBuilder" :template="templateForEdit" @reGet="getTemplates()" />
        <ChecklistFill
            v-model:visible="showFill"
            :passo="fillPasso"
            :template="fillTemplate"
            :execution="fillExecution"
            @saved="onPassoSaved"
        />
        <ChecklistView
            v-model:visible="showView"
            :execution="executionForView"
            @openPlan="openPlan"
            @realizarPasso2="iniciarPasso2"
            @solicitarLiberacao="abrirLiberacao($event, 'solicitar')"
            @assinarLiberacao="abrirLiberacao($event, 'assinar')"
            @exportar="abrirExportar"
        />
        <Dialog
            v-model:visible="showExportar"
            modal
            :draggable="false"
            header="Exportar relatório em PDF"
            :style="{ width: '440px' }"
            :breakpoints="{ '520px': '96vw' }"
        >
            <div v-if="exportExecution" class="exportBox">
                <div><b>{{ exportExecution.templateName }}</b> — {{ exportExecution.objeto }}</div>
                <div>Deseja o relatório com as imagens (fotos das respostas e das não conformidades)?</div>
                <small class="hint">Com imagens o arquivo fica maior e pode demorar alguns segundos para montar.</small>
                <small class="hint">Na janela que abrir, escolha <b>Salvar como PDF</b> como destino.</small>
            </div>
            <template #footer>
                <Button label="Sem imagens" icon="pi pi-file" class="rejectButton" :disabled="exportando" @click="exportarPdf(false)" />
                <Button label="Com imagens" icon="pi pi-images" class="acceptButton" :loading="exportando" @click="exportarPdf(true)" />
            </template>
        </Dialog>
        <ActionPlanModal v-model:visible="showActionPlan" :plan="planForEdit" @reGet="reloadExecAndPlans()" />
        <LiberacaoPendenciaDialog
            v-model:visible="showLiberacao"
            :execution="liberacaoExecution"
            :mode="liberacaoMode"
            @reGet="reloadExecAndPlans()"
        />
    </div>
</template>

<style scoped>
.main {
    width: 100dvw;
    height: 100%;
    min-height: 100dvh;
    background-color: var(--primary-color-gc);
    display: flex;
    flex-direction: column;
    align-items: center;
}
.dataCentral {
    width: 90%;
    height: 100%;
    margin-top: 50px;
    padding-bottom: 40px;
}
.kpis {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 16px;
    margin-bottom: 20px;
}
.kpi {
    background: var(--white-gc, #fff);
    border-radius: 10px;
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    box-shadow: 10px 10px 16px -9px rgba(0, 0, 0, 0.41);
    border-left: 6px solid var(--secondary-color-gc);
}
.kpi.alert { border-left-color: #ef4444; }
.kpi.alert .kpiValue { color: #dc2626; }
.kpi.warn { border-left-color: #f59e0b; }
.kpi.warn .kpiValue { color: #b45309; }
.kpiValue {
    font-weight: bolder;
    font-size: 1.8rem;
}
.infoTitle {
    color: gray;
}
.buttonsRow {
    width: 100%;
    display: flex;
    justify-content: center;
    margin: 0 0 20px;
    gap: 10px;
}
.tabIcon {
    margin-right: 8px;
}
.tableHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
}
.emptyTable {
    width: 100%;
    display: flex;
    justify-content: center;
}
.loadingBox {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
}
.actions {
    display: flex;
    align-items: center;
    gap: 4px;
}
.tags {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
}
.exportBox {
    display: flex;
    flex-direction: column;
    gap: 10px;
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
.hint {
    color: gray;
    font-size: 0.85rem;
}
:deep(.clickableRow) {
    cursor: pointer;
}
.loader {
    width: 84px;
    height: 84px;
    position: relative;
}
.loader:before,
.loader:after {
    content: '';
    position: absolute;
    right: 0;
    top: 0;
    width: 84px;
    height: 84px;
    border-radius: 50%;
    background: var(--secondary-color-gc);
    animation: push 1s infinite linear alternate;
}
.loader:after {
    background: var(--primary-color-gc);
    animation-direction: alternate-reverse;
}
@keyframes push {
    0% { width: 14px; height: 14px; }
    100% { width: 84px; height: 84px; }
}
@media (max-width: 1100px) {
    .kpis { grid-template-columns: repeat(3, 1fr); }
}
@media (max-width: 700px) {
    .kpis { grid-template-columns: repeat(2, 1fr); }
}
</style>
