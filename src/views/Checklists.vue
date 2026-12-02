<script>
import MenuBar from '../components/MenuBar.vue';
import ChecklistTemplateBuilder from '../components/checklistComponents/ChecklistTemplateBuilder.vue';
import ChecklistFill from '../components/checklistComponents/ChecklistFill.vue';
import ChecklistView from '../components/checklistComponents/ChecklistView.vue';
import ActionPlanModal from '../components/checklistComponents/ActionPlanModal.vue';
import { FilterMatchMode } from 'primevue/api';
import SelectButton from 'primevue/selectbutton';
import { count, list, pointer, remove, update } from '../services/checklistApi.js';
import {
    criticidadeInfo,
    formatDate,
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
            opcoesFiltroPlano: ['Pendentes', 'Concluídos', 'Todos'],

            filtersTemplates: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },
            filtersExecutions: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },
            filtersPlans: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },

            showBuilder: false,
            templateForEdit: null,
            showFill: false,
            templateForFill: null,
            showView: false,
            executionForView: null,
            showActionPlan: false,
            planForEdit: null,
        };
    },
    computed: {
        canManage() {
            const d = this.userInfos?.department;
            return d === 'Qualidade' || d === 'ADMINISTRACAO';
        },
        templatesVisiveis() {
            return this.canManage ? this.templates : this.templates.filter((t) => t.ativo !== false);
        },
        planosFiltrados() {
            if (this.filtroPlano === 'Pendentes') return this.actionPlans.filter((p) => p.status !== 'Concluído');
            if (this.filtroPlano === 'Concluídos') return this.actionPlans.filter((p) => p.status === 'Concluído');
            return this.actionPlans;
        },
        totalPendentes() {
            return this.actionPlans.filter((p) => p.status !== 'Concluído').length;
        },
        totalBloqueados() {
            return this.executions.filter((e) => e.status === 'Bloqueado').length;
        },
        totalAtivos() {
            return this.templates.filter((t) => t.ativo !== false).length;
        },
    },
    methods: {
        formatDate,
        resultadoSeverity,
        statusSeverity,
        statusPlanoSeverity,
        criticidadeInfo,

        loadAll() {
            this.getTemplates();
            this.getExecutions();
            this.getActionPlans();
        },
        async getTemplates() {
            this.loadingTemplates = true;
            try {
                this.templates = await list('ChecklistTemplate', { order: 'objeto,name' });
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingTemplates = false;
            }
        },
        async getExecutions() {
            this.loadingExecutions = true;
            try {
                this.executions = await list('ChecklistExecution', { order: '-dataExecucao' });
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingExecutions = false;
            }
        },
        async getActionPlans() {
            this.loadingPlans = true;
            try {
                this.actionPlans = await list('ChecklistActionPlan');
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingPlans = false;
            }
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
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: 'Erro ao atualizar', life: 3000 });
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
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: 'Erro ao excluir checklist', life: 3000 });
            }
        },
        startChecklist(t) {
            this.templateForFill = t;
            this.showFill = true;
        },
        qtdItens(t) {
            return t.items?.length || 0;
        },
        qtdCriticos(t) {
            return (t.items || []).filter((i) => tipoAvaliado(i.tipo) && i.criticidade === 'critico').length;
        },

        // ---------- Realizados ----------
        openExecution(e) {
            this.executionForView = e.data ?? e;
            this.showView = true;
        },
        onChecklistSaved(av) {
            this.getExecutions();
            this.getActionPlans();
            this.activeTab = av.status === 'Bloqueado' ? 2 : 1;
        },

        // ---------- Planos de ação ----------
        openPlan(e) {
            this.planForEdit = e.data ?? e;
            this.showView = false;
            this.showActionPlan = true;
        },
        // ---------- Exclusões ----------
        async deleteExecution(e) {
            const planos = this.actionPlans.filter((p) => p.execution?.objectId === e.objectId);
            const aviso = planos.length ? `\n\nOs ${planos.length} plano(s) de ação vinculado(s) também serão excluídos.` : '';
            if (!window.confirm(`Excluir o checklist "${e.templateName}" de ${e.objeto} (${formatDate(e.dataExecucao, true)})?${aviso}`)) return;
            try {
                // busca no servidor para não deixar plano órfão caso a lista local esteja desatualizada
                const vinculados = await list('ChecklistActionPlan', {
                    where: JSON.stringify({ execution: pointer('ChecklistExecution', e.objectId) }),
                    keys: 'objectId',
                });
                await Promise.all(vinculados.map((p) => remove('ChecklistActionPlan', p.objectId)));
                await remove('ChecklistExecution', e.objectId);
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Checklist realizado excluído', life: 3000 });
                this.reloadPlans();
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: 'Erro ao excluir checklist realizado', life: 3000 });
            }
        },
        async deletePlan(p) {
            if (!window.confirm(`Excluir o plano de ação do item "${p.itemLabel}" (${p.objeto})?`)) return;
            try {
                await remove('ChecklistActionPlan', p.objectId);
                // se não sobrou nenhum plano pendente, o checklist bloqueado é liberado
                const execId = p.execution?.objectId;
                if (execId) {
                    const pendentes = await count('ChecklistActionPlan', {
                        execution: pointer('ChecklistExecution', execId),
                        status: { $ne: 'Concluído' },
                    });
                    const exec = this.executions.find((e) => e.objectId === execId);
                    if (pendentes === 0 && exec?.status === 'Bloqueado') {
                        await update('ChecklistExecution', execId, {
                            status: 'Liberado após ação',
                            dataLiberacao: { __type: 'Date', iso: new Date().toISOString() },
                        });
                    }
                }
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Plano de ação excluído', life: 3000 });
                this.reloadPlans();
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: 'Erro ao excluir plano de ação', life: 3000 });
            }
        },
        reloadPlans() {
            this.getActionPlans();
            this.getExecutions();
        },
        atrasado(p) {
            if (!p.prazo || p.status === 'Concluído') return false;
            const prazo = new Date(p.prazo.iso ?? p.prazo);
            prazo.setHours(23, 59, 59);
            return prazo < new Date();
        },
    },
    mounted() {
        this.loadAll();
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
                <div class="kpi">
                    <span class="infoTitle">Checklists ativos</span>
                    <span class="kpiValue">{{ totalAtivos }}</span>
                </div>
                <div class="kpi">
                    <span class="infoTitle">Checklists realizados</span>
                    <span class="kpiValue">{{ executions.length }}</span>
                </div>
                <div class="kpi" :class="{ alert: totalBloqueados }">
                    <span class="infoTitle">Bloqueados (não podem sair)</span>
                    <span class="kpiValue">{{ totalBloqueados }}</span>
                </div>
                <div class="kpi" :class="{ alert: totalPendentes }">
                    <span class="infoTitle">Planos de ação pendentes</span>
                    <span class="kpiValue">{{ totalPendentes }}</span>
                </div>
            </div>

            <div class="buttonsRow" v-if="canManage">
                <Button
                    style="background-color: var(--secondary-color-gc); color: var(--primary-color-gc); font-weight: bold;"
                    icon="pi pi-plus"
                    label="Criar Checklist"
                    @click="newTemplate"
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
                        :globalFilterFields="['name', 'objeto', 'descricao']"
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

                        <Column field="objeto" header="Objeto / Equipamento" sortable></Column>
                        <Column field="name" header="Checklist" sortable></Column>
                        <Column header="Itens" style="width: 80px">
                            <template #body="{ data }">{{ qtdItens(data) }}</template>
                        </Column>
                        <Column header="Itens críticos" style="width: 120px">
                            <template #body="{ data }">
                                <Tag v-if="qtdCriticos(data)" severity="danger" :value="qtdCriticos(data)" />
                                <span v-else>0</span>
                            </template>
                        </Column>
                        <Column field="limiteCritico" header="Limite crítico" style="width: 120px">
                            <template #body="{ data }">{{ data.limiteCritico || '—' }}</template>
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
                                        label="Realizar"
                                        size="small"
                                        style="background-color: var(--secondary-color-gc); color: var(--primary-color-gc); border: none; font-weight: bold;"
                                        @click="startChecklist(data)"
                                    />
                                    <template v-if="canManage">
                                        <Button icon="pi pi-pencil" rounded text @click="editTemplate(data)" />
                                        <Button
                                            :icon="data.ativo === false ? 'pi pi-eye' : 'pi pi-eye-slash'"
                                            rounded
                                            text
                                            @click="toggleAtivo(data)"
                                        />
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
                        :globalFilterFields="['templateName', 'objeto', 'executadoPor', 'resultado', 'status']"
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

                        <Column field="dataExecucao.iso" header="Data" sortable style="width: 150px">
                            <template #body="{ data }">{{ formatDate(data.dataExecucao, true) }}</template>
                        </Column>
                        <Column field="objeto" header="Objeto" sortable></Column>
                        <Column field="templateName" header="Checklist" sortable></Column>
                        <Column field="executadoPor" header="Executado por" sortable></Column>
                        <Column field="pontuacao" header="Pontuação" sortable style="width: 110px"></Column>
                        <Column header="Não conformidades">
                            <template #body="{ data }">
                                <div class="tags">
                                    <Tag v-if="data.ncPorCriticidade?.leve" severity="info" :value="`L ${data.ncPorCriticidade.leve}`" />
                                    <Tag v-if="data.ncPorCriticidade?.moderado" severity="warning" :value="`M ${data.ncPorCriticidade.moderado}`" />
                                    <Tag v-if="data.ncPorCriticidade?.critico" severity="danger" :value="`C ${data.ncPorCriticidade.critico}`" />
                                    <span v-if="!data.totalNaoConformes">—</span>
                                </div>
                            </template>
                        </Column>
                        <Column field="resultado" header="Resultado" sortable>
                            <template #body="{ data }">
                                <Tag :value="data.resultado" :severity="resultadoSeverity(data.resultado)" />
                            </template>
                        </Column>
                        <Column field="status" header="Status" sortable>
                            <template #body="{ data }">
                                <Tag :value="data.status" :severity="statusSeverity(data.status)" />
                            </template>
                        </Column>
                        <Column header="Ações" v-if="canManage" style="width: 80px">
                            <template #body="{ data }">
                                <Button icon="pi pi-trash" rounded text severity="danger" @click.stop="deleteExecution(data)" />
                            </template>
                        </Column>
                    </DataTable>
                </TabPanel>

                <!-- ================= ABA 3: PLANOS DE AÇÃO ================= -->
                <TabPanel>
                    <template #header>
                        <i class="pi pi-exclamation-triangle tabIcon"></i>
                        <span>Planos de Ação</span>
                        <Tag v-if="totalPendentes" severity="danger" :value="totalPendentes" style="margin-left: 8px" />
                    </template>
                    <DataTable
                        :value="planosFiltrados"
                        :loading="loadingPlans"
                        dataKey="objectId"
                        v-model:filters="filtersPlans"
                        :globalFilterFields="['checklistName', 'objeto', 'itemLabel', 'responsavel', 'status', 'descricaoProblema']"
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
                            <div class="emptyTable"><strong>Nenhum plano de ação</strong></div>
                        </template>
                        <template #loading>
                            <div class="loadingBox"><span class="loader"></span></div>
                        </template>

                        <Column field="createdAt" header="Aberto em" sortable style="width: 120px">
                            <template #body="{ data }">{{ formatDate(data.createdAt) }}</template>
                        </Column>
                        <Column field="objeto" header="Objeto" sortable></Column>
                        <Column field="checklistName" header="Checklist" sortable></Column>
                        <Column field="itemLabel" header="Item"></Column>
                        <Column field="criticidade" header="Criticidade" sortable>
                            <template #body="{ data }">
                                <Tag :value="criticidadeInfo(data.criticidade).label" :severity="criticidadeInfo(data.criticidade).severity" />
                            </template>
                        </Column>
                        <Column field="responsavel" header="Responsável">
                            <template #body="{ data }">{{ data.responsavel || '—' }}</template>
                        </Column>
                        <Column field="prazo.iso" header="Prazo" sortable>
                            <template #body="{ data }">
                                <span :class="{ late: atrasado(data) }">{{ formatDate(data.prazo) }}</span>
                                <Tag v-if="atrasado(data)" severity="danger" value="Atrasado" style="margin-left: 6px" />
                            </template>
                        </Column>
                        <Column header="Evidências">
                            <template #body="{ data }">
                                <span class="hint">
                                    Antes: {{ data.evidenciaAntes?.length || 0 }} · Depois: {{ data.evidenciaDepois?.length || 0 }}
                                </span>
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
            </TabView>
        </div>

        <ChecklistTemplateBuilder
            v-model:visible="showBuilder"
            :template="templateForEdit"
            @reGet="getTemplates()"
        ></ChecklistTemplateBuilder>
        <ChecklistFill
            v-model:visible="showFill"
            :template="templateForFill"
            @saved="onChecklistSaved"
        ></ChecklistFill>
        <ChecklistView
            v-model:visible="showView"
            :execution="executionForView"
            @openPlan="openPlan"
        ></ChecklistView>
        <ActionPlanModal
            v-model:visible="showActionPlan"
            :plan="planForEdit"
            @reGet="reloadPlans()"
        ></ActionPlanModal>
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
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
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
.kpi.alert {
    border-left-color: #ef4444;
}
.kpi.alert .kpiValue {
    color: #dc2626;
}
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
    margin: 20px 0;
    gap: 10px;
}
.kpis + .buttonsRow,
.kpis {
    margin-bottom: 20px;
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
}
.hint {
    color: gray;
    font-size: 0.85rem;
}
.late {
    color: #dc2626;
    font-weight: bold;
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
@media (max-width: 900px) {
    .kpis { grid-template-columns: repeat(2, 1fr); }
}
</style>