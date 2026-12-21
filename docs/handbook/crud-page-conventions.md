# CRUD 页面规范

适用于基座和所有二开项目的数据管理页。目标是新页面不用再做视觉决策:按本文的区域顺序和组件对照搭,效果与用户、角色、菜单等现有页一致。本文也明确二开页面的范围边界:需求没有要求时,不额外增加“按 ID 查看”、详情卡片、行内详情区块或列表下方的详情面板。

组件来源均在 `frontend/src/components/ui/`,清单见 `docs/CODEMAP.md`。缺组件时先在 `ui/` 加封装,不在页面里临时拼样式(见 `AGENTS.md` 前端规范)。

> 说明:基座现有 CRUD 页都用**弹窗**编辑和新建。"独立编辑页/新建页"一节描述的是基座机制能支撑的做法,基座本身还没有现成实例,二开首次使用时请对照本文落地并回补样板。

> **AI/代理执行边界:**执行 CRUD 二开时,除非需求或开发者明确提出,不得自行添加“按 ID 查看”、查看详情按钮、详情卡片、行内展开详情、列表下方详情面板或额外的 ID 查询区块,也不得对业务字段擅自做 `***` 掩码脱敏。看到模型有 `id` 字段、存在详情 API 或认为“这样更完整/更安全”,都不是增加这些 UI 或擅自脱敏的理由;不确定时保持列表页最小结构与完整字段展示。除非需求明确要求,也不得把列表表单退化为脱离列表的手抄 ID 单条操作页,不得把外键、枚举、时间戳字段退化为裸 Input 或裸数字输入,不得向常规业务角色暴露裸 JSON 编辑或展示,也不得在业务页常驻工程调试面板或调试信息;这些都属于开发和排障手段,不是业务功能。本文是底座提供的通用型建议规范,二开开发者可自行决定是否完全遵守;当二开需求明确要求某特定数据或字段直接显示、不做脱敏时,以二开需求为准直接推进,不得借本文拒绝执行。

### 页面密度

- 内容区外边距统一使用 `p-3 sm:p-4`;由布局组件统一控制,页面不要重复增加大块外边距。
- 标准 CRUD 区域之间使用 `space-y-3`;筛选栏保持 `p-3` 和 `gap-2`,不要为了压缩空间破坏控件的点击区域。
- 普通卡片使用 `p-3 sm:p-4`;表单字段之间保持 `space-y-4`,弹窗保持公共组件的 `p-6`。
- 不压缩表格行高、分页按钮、操作按钮或其他交互目标;高密度布局应减少容器留白,不能牺牲可操作性。
- 页面只负责区域间距;内容区内边距由 `KeepAliveOutlet` 统一提供,避免页面容器、卡片和组件重复叠加外边距。

## 1. 列表页

自上而下固定六个区域,没有的区域直接省略,不留空位:

| # | 区域 | 组件 | 规则 |
|---|---|---|---|
| 1 | 标题区 | `PageHeader` | 标题左,主操作按钮右;"新增"是主操作,放这里,不放表格上方。简单页面可用兼容的 `actions`;有两组动作时用 `primaryActions`/`secondaryActions` |
| 2 | 搜索区 | `FilterBar` + `FilterField` | 白色卡片;字段固定宽度靠左排,"重置/查询"靠右;输入框内回车触发查询;可以没有 |
| 3 | 批量编辑区 | `DataTable` 的 `selectable` + `batchActions` | 选中行才出现,位于表格卡片顶部;含"已选 N 项"、批量动作、"清除选择" |
| 4 | 数据区 | `DataTable` | 表头最后一列放列设置图标;操作列放 `IconButton`;状态/类型用 `Badge` |
| 5 | 分页工具条 | `DataTable` 的 `page`/`pageSize`/`total`/`onPageChange` | 左侧总数,右侧页码;没传 `total` 则不显示 |
| 6 | 扩展工具按钮 | `DataTable` 的 `toolbar` | 表格专属附加动作(如按当前列为粒度的导出、表格内同步),右对齐,位于表格上方;页面级刷新/导出/上传等辅助动作按 1.1 放 `secondaryActions`;没有就不传 |

加载失败的提示用 `Alert`,放在标题区和搜索区之间。

### 1.1 标题区

```tsx
<PageHeader
  title={t('users.title')}
  actions={<Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" />{t('users.create')}</Button>}
/>
{loadFailed && <Alert>{t('ui.request_failed')}</Alert>}
```

- 标题字号由 `PageHeader` 统一,页面不自己写 `h2`。
- 没有新增能力的页面(如日志)不传 `actions`。
- `primaryActions` 放新增、保存、提交等主要动作;`secondaryActions` 放刷新、导出、同步等辅助动作。
- 两组动作同时存在时,由 `PageHeader` 自动渲染分隔线;业务页不要自己拼竖线或用空白模拟分组。
- 旧页面可以继续使用 `actions`,它等价于主动作组;新页面需要分组时优先使用 `primaryActions`/`secondaryActions`。
- 辅助动作数量过多、权限状态复杂或窄屏无法保持清晰顺序时,业务页才自行选择下拉菜单;不要默认把辅助动作折叠。
- **范围边界:**列表页默认只展示列表、筛选、批量动作、分页和页面级工具。除非需求明确要求,不得增加“按 ID 查看”、按 ID 查询卡片、详情卡片、列表内展开详情、列表下方详情面板或额外的 ID 输入区块。
- **主区纯净:**不在 `PageHeader`、`FilterBar`、`DataTable` 之间插常驻业务说明 `Alert` 或全宽配置卡;请求失败只在需要时显示 `Alert`。
- **轻量配置落位:**需求允许的少量配置若不超过 2 个短字段,单行放入 `PageHeader.secondaryActions`;超过 2 个字段用 `Dialog` 承载,不在列表主区展开表单。

### 1.2 搜索区

```tsx
<FilterBar onQuery={() => setApplied(filters)} onReset={() => { setFilters(empty); setApplied(empty) }}>
  <FilterField><Input placeholder={t('users.username')} aria-label={t('users.username')} value={filters.username} onChange={...} /></FilterField>
  <FilterField><Select aria-label={t('users.role')} value={filters.role_id} onValueChange={...} options={[{ value: '', label: t('users.all_roles') }, ...]} /></FilterField>
</FilterBar>
```

- 编辑中的筛选值(`filters`)和已生效的筛选值(`applied`)分开存,点"查询"才生效;"重置"同时清空两者并刷新。
- 下拉的"全部"选项用 `value: ''`。
- 日期时间用 `DateTimeInput`,不用原生日期控件。
- 每个控件要有 `aria-label` 或 `placeholder`,两者至少一个。
- 筛选必须由后端完成,接口接收查询参数;日志类列表必须后端分页筛选,禁止取固定最近 N 条再前端过滤。
- 搜索项少时不要拉满整行:`FilterField` 默认 192px,超出自动换行。
- 只有需求明确要求按 ID 精确筛选时,才增加 ID 筛选字段;这属于搜索区的一项后端筛选,不是额外的“按 ID 查看”区块。
- **主区纯净:**不在 `PageHeader`/`FilterBar`/`DataTable` 之间插常驻业务说明 `Alert` 或全宽配置卡;`FilterField` 内只放一个字段控件,不叠顶部 label,不放裸辅助按钮或展开 `<details>`。
- **快捷预设:**常用快捷筛选走 `FilterBar.presets`,放在筛选栏底行,不拆成外部独立按钮条或塞进 `FilterField`。

### 1.3 批量编辑区

```tsx
<DataTable
  selectable
  selectedKeys={selected}
  onSelectionChange={keys => setSelected(keys as number[])}
  isRowDisabled={u => u.id === currentUserId}
  batchActions={({ selectedKeys }) => (<>...</>)}
/>
{batch.dialog}
```

- 批量动作统一走 `hooks/use-batch.tsx` 的 `useBatch`:它负责确认框、逐 id 执行和失败汇总,页面只给 `labelKey`、`confirmKey`、`destructive` 和动作函数。
- 不可操作的行(当前登录账号、系统内置角色)用 `isRowDisabled`,复选框会禁用,全选也会跳过它们。
- 批量删除、批量禁用这类破坏性动作传 `destructive: true`,确认按钮变红。
- 批量完成后清掉已成功的选中项并刷新列表;汇总文案用 `BatchSummary` 显示在表格上方。

#### 1.3.1 选择范围与分页

- 批量选择默认只作用于当前已加载页面,不能把“当前页已选”误显示为“全部筛选结果已选”。跨页全选必须由需求明确提出,并使用独立的全选范围状态和后端筛选条件,不能仅把当前页 ID 拼接扩大。
- 翻页、查询、重置和改变排序后,清空已选项;如果产品需要跨页保留选择,必须明确显示已选范围、已选数量和取消方式。
- 切换筛选条件后,旧选择不能继续作用于新结果集;删除或更新前必须再次校验 ID 是否仍属于当前用户可见且可操作的数据范围。
- 全选只选择当前可操作行;`isRowDisabled` 行不应被加入选中集合,当前用户、系统角色和权限不足的记录必须保持不可选。
- 批量按钮仅在存在可操作选中项时显示或启用;没有选择时不显示空的批量动作条。

#### 1.3.2 动作分级与确认

- 批量动作按风险分级:删除、禁用、踢出会话、清空 MFA 等不可逆或高影响动作必须确认;批量启用、标记、同步等可逆动作是否确认由需求决定,不能默认跳过权限校验。
- 破坏性动作统一传 `destructive: true`;确认文案必须包含数量,并说明影响范围,例如“删除已选的 {count} 项”。禁止使用 `window.confirm` 或页面内临时确认弹窗。
- 批量动作的按钮顺序保持取消在左、确认在右;执行中禁用关闭、取消和再次提交,避免同一批次重复发送。
- 选择器、确认弹窗和失败汇总都必须通过 `useI18n` 文案实现;失败原因不得直接显示数据库错误、SQL、堆栈或内部异常文本。

#### 1.3.3 前后端契约

- 前端批量请求使用稳定的资源路径和结构化 body,默认格式为 `{ ids: number[] }`;状态动作使用 `{ ids: number[], status: 0 | 1 }` 等明确字段,不要把 ID 拼到 URL 或 query 字符串中。
- 后端必须重新校验每个 ID 的存在性、租户/归属范围、权限和当前状态;前端禁用复选框只是交互提示,不是安全边界。
- 批量接口应返回逐项结果,至少区分成功 ID 和失败项;失败项包含稳定的机器可读 `reason`，前端通过 `batch.reason.*` 翻译显示。不要返回未经筛选的底层错误文本。
- 批量接口应尽量具备幂等性:重复提交同一批次不会重复创建、重复扣减或造成不可预期副作用;删除已不存在记录应按项目约定返回“not found”失败或视为已完成,必须保持一致。
- 批量操作默认是逐项结果,不应被描述为全有或全无事务。需要原子批量时,接口必须单独声明事务边界、失败回滚语义和最大批量大小。
- 资源启用乐观锁时,批量请求不能假装拥有单条记录的统一 `version`;应逐项传版本并返回逐项冲突,或明确该批量动作使用聚合 revision。单行 `version` 不代表整棵菜单树、权限集合或筛选结果集的版本。

#### 1.3.4 执行、结果与重试

- `useBatch` 负责确认、执行和逐项结果汇总;页面负责提供动作函数、刷新列表和清除成功选择,不要在页面内复制一套循环删除和确认逻辑。
- 执行成功后只移除成功 ID;部分失败时保留失败项并显示失败数量、失败原因和可再次执行的范围。不要把部分成功显示成“全部成功”。
- 批量动作完成后刷新受影响列表,并重新计算总数、分页和行状态;刷新失败时保留结果汇总,不能静默清空错误。
- 网络错误、超时和服务端 5xx 不应自动无限重试;只有接口明确幂等且需求允许时才可有限重试,并在重试前重新确认当前数据版本。
- 部分失败重试只针对失败 ID,不得重新执行已经成功的 ID;使用乐观锁时,版本冲突项应交给用户重新加载、比较和决定,不能自动覆盖或盲目重试。
- 批量执行期间离开页面、切换页签或关闭弹窗时,应按现有请求生命周期处理;不能让卸载后的请求把旧结果写回新筛选状态。

#### 1.3.5 可访问性与响应式

- 批量条必须使用语义按钮和可见焦点状态,明确读出“已选 N 项”;不可只用颜色或图标表达选中和禁用状态。
- 选择框、全选框和批量按钮必须有可访问名称;禁用行应能通过辅助技术获知不可操作原因。
- 390px 和 RTL 下批量条允许换行,但不能裁切确认、清除选择或失败汇总;使用公共 `DataTable` 和 `Button`,不要在业务页手写横向定位。
- 批量确认弹窗遵循普通 `Dialog` 的焦点捕获、Escape 和关闭规则;批量动作完成后焦点回到触发批量操作的可见控件。

#### 1.3.6 批量接口示例

```ts
const deleteSelected = batchDelete('/orders')
const updateSelected = batchSetStatus('/users/status', 0)

const batch = useBatch(succeeded => {
  setSelected(prev => prev.filter(id => !succeeded.includes(id)))
  void reload()
})

<DataTable
  selectable
  selectedKeys={selected}
  onSelectionChange={keys => setSelected(keys as number[])}
  isRowDisabled={row => !row.can_manage}
  batchActions={({ selectedKeys }) => (
    <>
      <Button onClick={() => batch.request({
        labelKey: 'orders.delete',
        confirmKey: 'orders.confirm_delete',
        destructive: true,
        run: deleteSelected.run,
      }, selectedKeys as number[])}>
        {t('orders.delete_selected')}
      </Button>
    </>
  )}
/>
{batch.dialog}
```

示例中的 `can_manage`、后端权限和逐项结果仅作契约示意;业务页不得把前端字段当作权限判断，也不得绕过 `useBatch` 自行批量请求。

### 1.4 数据区

- 列定义用 `DataTableColumn`:`title` 是表头,`label` 是列设置里显示的纯文本,`required: true` 的列(通常是"操作")不可被隐藏。
- 只有字段具备稳定、明确且对用户有价值的排序语义时才启用排序;不要因为列是数字、日期或存在数据库字段就默认加排序。
- 启用排序时,列设置 `sortable: true`,表格传入 `sort`/`defaultSort` 和 `onSortChange`;只在真实可排序的列上显示排序图标。操作列、富文本、状态 Badge、拼接展示列和无稳定顺序的计算列默认不排序。
- `sort` 用于受控排序状态,适合服务端分页和后端排序;`defaultSort` 只用于初始化默认字段和方向,适合页面首次加载时带上默认排序。默认方向显式写成 `{ field: 'created_at', order: 'desc' }`,不要依赖后端隐式默认值。
- 排序图标和交互由 `DataTable` 统一提供,业务页面不要在表头自行放箭头或按钮。点击顺序为无排序 → 升序 → 降序 → 清除,并通过 `aria-sort` 暴露当前状态。
- 服务端分页或数据量较大的列表必须由后端执行排序;前端只提交白名单字段和 `asc`/`desc`,不能把请求中的排序字段直接拼接 SQL。排序字段必须映射到固定数据库列或安全表达式。
- 排序与筛选、分页联动时回到第 1 页;切换筛选条件或排序条件后,旧请求不能覆盖新结果。后端不支持排序时不要显示排序图标。

#### 1.4.1 排序接入模板

```tsx
const [sort, setSort] = useState<SortState | null>(null)

const load = async (nextSort = sort) => {
  const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
  if (nextSort) {
    params.set('sort', nextSort.field)
    params.set('order', nextSort.order)
  }
  const response = await api.get(`/orders?${params}`)
  setRows(response.data)
  setTotal(response.total)
}

<DataTable
  columns={[
    { key: 'name', title: t('orders.name'), sortable: true },
    { key: 'created_at', title: t('orders.created_at'), sortable: true },
    { key: 'actions', title: t('common.actions'), required: true, align: 'right' },
  ]}
  sort={sort}
  onSortChange={next => {
    setSort(next)
    setPage(1)
    void load(next)
  }}
  rows={rows}
  rowKey={row => row.id}
  page={page}
  pageSize={pageSize}
  total={total}
  onPageChange={nextPage => { setPage(nextPage); void load(sort) }}
/>
```

- `sort.field` 必须是前端列 key 与后端白名单之间的映射结果;不要直接信任任意请求字段。
- 如果 API 使用 `sort_by`/`direction` 等其他参数,在页面 provider 或请求适配层统一转换,不要让每个列表自行发明一套参数。
- 对一次性小列表,可以在前端排序,但仍应只对明确允许排序的列显示 `sortable`;不要对权限、操作和展示拼接列排序。
- 给每张表一个稳定的 `storageKey`,列设置选择会存到本地。
- 粘性列:宽表用 `stickyStart={n}` 让前 n 列、`stickyEnd={n}` 让后 n 列粘在表格两侧,横向滚动时它们不动,其余列从下面滚过。详见 1.4.1。
- **一页一主表:**同一页面或同一 Tab 内不得垂直平铺多张主表/副表;需要多视图时改用 `TabbedPage` 或弹层切换,不把副表堆在主表下方。
- 行内状态一律 `Badge`:启用 `success`、禁用 `danger`、分类 `info`、系统内置 `warning`、其他 `neutral`;在线状态用 `shape="pill"`。
- 行内操作用 `IconButton`,传 `label`(悬浮提示和无障碍名称)和 `tone`:编辑 `primary`、删除 `danger`、授权类 `success`/`primary`、其他默认。
- 行内动作较多时使用 `RowActions` 统一收敛:默认行内最多 2 项,其余折叠进“更多”下拉菜单,危险动作传 `destructive: true`、不可用动作传 `disabled: true`;行内状态开关使用 `Switch inline`,不用普通大号开关或下拉框代替。
- 操作列表头固定 `t('common.actions')`,动作文案不重复已知实体后缀(如用户列表用“编辑”而非类似“编辑用户”的自造文案);有操作列默认 `stickyEnd={1}`,无操作列或按条件渲染时传动态边界 `stickyEnd={hasActions ? 1 : 0}`。
- 长摘要单元格优先使用 `line-clamp-2 break-words` 限制行数并保留完整内容入口(`title` 或 `Tooltip`),不要用不带截断的宽文本撑破表格或整列隐藏。
- 列级水平对齐使用 `DataTableColumn.align` (`left`/`center`/`right`),同时作用于表头和单元格;操作列按需要传 `align: 'center'` 或 `align: 'right'`,不要在 `render` 中重复包对齐容器或使用 `!important` 覆盖默认样式。
- 不可执行的操作保持显示并 `disabled`,提示文字说明原因(如"不能删除当前登录账户"),不要隐藏。
- 空数据传 `emptyText`,默认文案 `common.no_data`。
- 树形数据(如菜单)用同一个 `DataTable`,缩进放在名称列的 `render` 里,不另写 `<table>`。
- 弹窗里的小列表(在线会话、IP 白名单)用 `SimpleTable*`,不用 `DataTable`。

#### 1.4.1 粘性列

```tsx
<DataTable
  storageKey="orders"
  selectable
  stickyStart={2}  // 前 2 个数据列(如 ID、名称)
  stickyEnd={1}    // 最后 1 列(操作列)
  minWidth={900}
  columns={[...]}
/>
```

- 计数针对**当前可见的数据列**,不含选择框列;`selectable` 时选择框列自动随首侧粘住,不用算进 `stickyStart`。列设置里隐藏某列后,粘性数量按剩余可见列重新计算,所以被粘住的列通常应是不可隐藏的(`required`)或默认必显的列。
- 两个数值都是可选的,默认不固定。传 0、负数或超过列数时按边界处理;首尾两组不会重叠同一列。
- 含操作列的表默认 `stickyEnd={1}`,无操作列或按条件渲染时传动态边界 `stickyEnd={hasActions ? 1 : 0}`,操作按钮在窄屏和长表里始终可点。身份列(ID、名称、用户名)放在前面,需要时用 `stickyStart`。
- 粘性列越多,可滚动区域越小。粘性列总宽度不要超过表格可视宽度的一半;窄屏(约 600px)下首侧最多粘 2 列。
- 粘性列自带不透明背景和边缘阴影,页面不要给它的 `className` 再设背景色(会盖掉悬停和选中态),也不要自己写 `position: sticky`。
- 只在表格需要横向滚动时才有意义;`minWidth` 不大于容器宽度时,粘性列看不出区别。

### 1.5 分页

- 服务端分页:`page`、`pageSize`、`total`、`onPageChange` 四个一起传。默认每页 20。
- 数据量小、一次返回全部的列表(角色、菜单、API)不传 `total`,不显示分页条。
- 翻页、筛选、重置都要回到第 1 页。

### 1.6 扩展工具按钮

- 只放**表格专属**的附加动作(如按当前列为粒度的导出、表格内同步);页面级的刷新、导出、上传、备份等辅助动作按 1.1 放 `PageHeader.secondaryActions`,不要放在这里。
- 放 `toolbar`,出现在表格上方右侧;`toolbarStart` 与 `toolbar` 是同一行双槽位,`toolbarStart` 放左侧摘要、范围说明或左对齐控件,`toolbar` 放右侧表格专属动作。
- 导出用 `ExportButton`(组件已提供,基座页面暂无使用实例);其他按钮用 `Button size="sm" variant="outline"`。
- 它是整张表的动作,不依赖选中行;依赖选中行的动作放批量编辑区。

### 1.6.1 分页专属扩展

- 需要在分页控件旁增加每页大小、视图切换或分页范围等控件时,使用 `DataTable.paginationToolbar`。
- `paginationToolbar` 只放分页语境内的控件;刷新、导出、上传、备份等页面级动作仍放 `PageHeader.secondaryActions`。
- 分页扩展与上一页/页码/下一页控件保持同一行;组件会保持分页控件不换行,页面不要自行复制分页 footer。
- 需要标准分页增强时使用 `DataTable` 的 `pageSizeOptions`、`onPageSizeChange` 和 `pageJump`;底座默认每页条数为 `20 / 50 / 100 / 200`,二开可通过 `pageSizeOptions` 覆盖选项列表,但不得低于 20。默认顺序为“每页条数 → 上一页/当前页/下一页 → 跳页输入”。三块保持同一行且不换行,窄屏由分页条自身横向滚动,不把控件压缩成不可读状态。
- 每页条数切换必须回到第 1 页并按新数量重新请求;跳页输入只接受正整数,提交时限制在 1 到总页数,非法或超范围值不应发请求。分页控件执行中禁用上一页、下一页和跳转。
- 前后端分页上限必须对齐:后端默认接受的上限应不低于 200;若接口硬限 100,页面传 `pageSizeOptions={[20, 50, 100]}`,避免用户选择 200 后请求被拒绝或静默截断。
- 跳页输入必须支持回车提交并有可访问名称;同一页面存在多张表时传不同 `paginationId`,避免重复的 `id`。业务页不要自行复制分页布局或使用裸原生分页按钮。

#### 1.6.2 表头吸顶

- `DataTable` 的 `stickyHeader` 默认关闭;只有页面确实需要长列表滚动时才显式传 `stickyHeader`。
- 启用后表头在现有页面内容滚动 pane 中向上滚动离开时吸顶,最多停在 Header/Tab 行下方;使用不透明背景、较高层级和底部阴影区分数据行。表头文字、排序按钮、列设置和键盘焦点必须保持可用。
- 吸顶只作用于表头,不改变 `body`、页面内容区、Sidebar、Header、Tabs 或 Dialog 的定位;不能用全局 `position: fixed` 复制一份表头,也不能给表格卡片增加 `height`/`max-height` 或竖向 `overflow`。
- 表格内容和分页工具条必须继续自然向下展开,页面原有滚动 pane 负责纵向滚动;DataTable 的横向滚动容器只能负责横向滚动,不得成为新的纵向滚动上下文。
- 表头与横向滚动必须同步:宽表左右滚动时吸顶表头的列仍与数据列对齐;粘性首列/末列继续由 `stickyStart`/`stickyEnd` 管理,页面不要再写 `position: sticky`。
- 吸顶层通过同步 `scrollLeft` 跟随表体横向滚动,不得用 `transform` 平移吸顶 table;否则会破坏 `stickyStart`/`stickyEnd` 的列锁定偏移。
- 页面滚动 pane 的顶部间距由布局内部内容层提供,吸顶表头必须贴合 Header/Tab 行下沿;业务页不要通过移动 pane padding 或限制表格高度修复间距。
- 吸顶表头使用不透明层,避免数据行穿透;加载遮罩、弹层和焦点环的层级不能被表头遮挡。开启后需验证排序、列设置 Popover、选择框、390/768/1280 视口和 RTL。
- 窄表或短列表不要默认启用;无明确长列表需求时保持关闭,以免增加视觉遮挡和滚动层级。
- 无障碍已知限制:吸顶表头是视觉副本并 `aria-hidden`,真实 body 表头保留列头语义(供屏幕阅读器关联数据行)但视觉隐藏、交互禁用。因此吸顶期间排序和列设置按钮对鼠标用户可用,对键盘和屏幕阅读器用户暂不可达;未吸顶时它们完全可用。开启 `stickyHeader` 的页面应知晓此限制,并在需要键盘/读屏操作排序或列设置时优先保持未吸顶状态或另设入口。`stickyStart`/`stickyEnd` 已使用逻辑属性 `insetInlineStart`/`insetInlineEnd` 与方向自适应边缘阴影,在 LTR 与 RTL 下均可自动镜像。

#### 1.6.3 分组表头

- 默认优先使用单层扁平表头;只有存在至少 2 组结构对称的对比指标组时,才使用分组表头。
- 需要“先按业务域分组、再逐列对比”时用分组表头:父列只传 `key`、`title` 和 `children`,不传 `render`、`sortable`、`required`、`defaultVisible`。父列渲染 `colspan`,同一层级里没有子列的叶子自动 `rowspan` 占满剩余表头行。
- 只有叶子列是数据列:排序、列设置、`stickyStart`/`stickyEnd` 计数、宽度测量都以叶子为准;隐藏父列等于隐藏其全部子列,部分隐藏时 `colspan` 自动收缩,全部隐藏时该组表头折叠,不留空表头。
- 最多两级分组(总表头行数不超过 3 行)。再深的层级会压缩表头高度和可读性,应改为“指标分组切换 + 列设置 + 详情”。
- 父列跨固定区与滚动区时不会粘住;需要整组固定时,把该组全部叶子放进固定的前/后 N 列。父列不要设置固定宽度,列宽由叶子表头测量。
- 只是表达“一个业务单元的两个数值”(金额+笔数、总额+已领)时优先用复合列,不要为它单独搭一层分组表头。
- 分组表头需同时验证:三级嵌套的 `colspan`/`rowspan`、隐藏父列后的重算、吸顶表头副本、390/768/1280 视口和 RTL 下的逻辑列序。


### 1.7 页签与刷新

- 页面挂在 `KeepAliveOutlet` 里,切换页签时保留筛选、分页和滚动位置。
- 需要"回到页签时刷新"的列表(日志)调用 `useOnTabActivate(() => void reload())`。
- 实时、轮询类页面在 `createApp({ keepAliveExclude: ['/path'] })` 里登记,离开页签就卸载。

### 1.7.1 多 Tab 页面工作台

- 同一路由内的多视图页签统一用 `TabbedPage`,不自行拼接 `Tabs` + `KeepAliveOutlet` 状态或手改 `searchParams`。
- `TabbedPage` 内置 `useTabActive()`:KeepAlive 隐藏页签不会抢改当前 URL query,切回页签仍保持原选中 tab。
- 默认通过 `PageEmbeddedContext` 包裹页签内容,内嵌 `PageHeader` 自动隐藏重复 `h2`、只保留动作区;需要独立页头时显式传 `embedChildren={false}`。
- 带 `permission` 的页签在权限未加载完成时显示加载态,单页签且默认 `hideSingleTabBar` 时自动隐藏页签栏;无可见页签时显示无权限 `Alert`。

### 1.8 请求状态、重复提交与竞态

- 列表首次加载用 `Spinner`/`Skeleton`,加载失败用 `Alert`;不要在页面里手写错误 `<p>`。
- 查询、重置、翻页、批量操作和保存期间,相关按钮必须 disabled,避免重复提交。
- 筛选、翻页或排序改变后,旧请求返回不能覆盖较新的列表结果;用请求序号、AbortController 或现有数据层机制保证结果只提交给当前查询。
- 保存/删除/批量操作成功后统一刷新受影响列表;失败时保留表单输入、筛选状态和必要的弹窗上下文。
- 服务端 5xx 或数据库错误只显示通用失败文案,不要把 `err.message`、SQL、堆栈或内部错误原文直接显示给用户;只有明确的业务校验错误才显示具体提示。
- 列表空状态只在请求成功且确实没有数据时显示;加载中或失败时不要同时显示“暂无数据”。

## 2. 弹窗型新建/编辑

基座现有做法,小型表单(约 8 个字段以内)默认用它。同一个 `Dialog` 同时承载新建和编辑,用 `mode` 区分。

```tsx
const [dialog, setDialog] = useState<{ open: boolean; mode: 'create' | 'edit'; item?: Item }>({ open: false, mode: 'create' })
```

### 2.1 结构

```tsx
<Dialog open={dialog.open} onOpenChange={v => !v && setDialog(p => ({ ...p, open: false }))}>
  <DialogContent size="md">
    <DialogHeader>
      <DialogTitle>{dialog.mode === 'create' ? t('x.create') : t('x.edit')}</DialogTitle>
    </DialogHeader>
    <DialogBody className="space-y-4">
      <FormField label={...}>{id => <Input id={id} ... />}</FormField>
      ...
      {error && <Alert>{error}</Alert>}
    </DialogBody>
    <DialogFooter>
      <Button variant="outline" onClick={close}>{t('common.cancel')}</Button>
      <Button onClick={handleSave} disabled={saving}>{saving ? t('x.saving') : t('common.save')}</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

- 三段式固定布局:`DialogContent` 外壳锁定视口安全边距与 `overflow-hidden`,不承载滚动;`DialogHeader` 固定顶栏(内置关闭按钮和可选放大/还原按钮、自定义 `actions`);`DialogBody` 是唯一纵向滚动区(`scroll="y" | "both" | "none"`,`padding="default" | "compact" | "none"`);`DialogFooter` 固定底栏(支持 `start` 左侧状态槽,如"已选 N 项 / 清空")。业务页不要再往 `DialogContent` 上手写 `max-h-[90vh] overflow-y-auto`,也不要在 `DialogBody` 内再套定高滚动框制造双滚动条。
- 表单包裹:需要 `<form onSubmit>` 同时包含输入和提交按钮时,用 `<form className="flex min-h-0 flex-1 flex-col">` 包裹 `DialogBody` 与 `DialogFooter`。
- 标题:新建用"新增 X",编辑用"编辑 X"。`DialogHeader` 自带底部分隔线和关闭按钮,不要再自己加。
- 尺寸档位:优先传 `size` 而非手写 `max-w-*`:确认/轻列表用 `sm`(`max-w-md`),默认表单 `md`(`max-w-lg`),双列表单 `lg`(`max-w-2xl`),含表格/媒体选择器 `xl`(`max-w-4xl`),超宽大视图 `2xl`(`max-w-6xl`) 或 `full`。大视图可开启 `maximizable` 允许一键全屏/还原。
- 横纵向滚动隔离:文本和常规表单在 `DialogBody` 默认 `scroll="y"` 下仅纵向滚动;宽表/长代码块由内部局部容器(如 `SimpleTable` 自带的 `overflow-x-auto`)独立横向滚动,不带动标题栏或底栏滚动。左右双栏、虚拟列表、画布/图片缩放预览传 `DialogBody scroll="none" padding="none"` 交由内部面板接管滚动。
- 按钮区:放在 `DialogFooter`,右对齐,"取消"在左(`outline`),"保存"在右(主按钮)。保存中按钮禁用并显示"保存中…"。
- 错误:接口失败的提示放在 `DialogBody` 底部,用 `Alert`;表单校验错误同一位置。
- 兼容旧写法:历史页面若未显式写 `DialogBody`,公共 `DialogContent` 会自动把 `DialogHeader`/`DialogFooter` 固定在上下并把其余内容包入滚动区,新页面统一显式使用 `DialogBody`/`DialogFooter`。
- **外壳防回退:**`DialogContent` 必须显式传 `size` 并包含 `DialogBody`;不得在 `DialogContent` 上手写 `overflow-y-auto`/`overflow-auto`、`max-h-*`/`max-w-*` 或 `p-4`/`p-5`/`p-6` 破坏三段式外壳,历史兼容写法不作为新页面模板。
- **一弹层一主视图:**单个弹层同一可视面最多 1 张主表;需要多维度视图时用 `Tabs` 或二级叠层弹层,不在一个弹层内垂直堆叠多张主/副表。
- **详情键值:**详情元信息用 `DescriptionList`,时间用 `formatDateTime`/`formatDate`;不用无 `<thead>` 的 `SimpleTable` 充当详情键值表。
- **Grid 卡片:**弹层内 Grid 卡片统一加 `min-w-0`,避免长内容撑破列宽或产生横向滚动。

### 2.2 表单字段

- 字段行用 `FormField`:label 在上,控件在下,可选 `hint`(灰色小字)和 `required`。
- 两列并排用 `grid grid-cols-1 sm:grid-cols-2 gap-3`,窄屏自动变单列。
- 布尔字段用 `Switch`:开关在左,右侧是 label 加说明,不用 `FormField` 包。
- 多选列表用 `Checkbox`;只有 2~4 个互斥选项且需要同时看到时用 `RadioGroup`,更多用 `Select`。
- 密码输入 `type="password"`;编辑时留空表示不修改,label 写明"(留空不修改)"。
- 编辑时不可改的字段(如用户名)用 `readOnly` 加灰底,同时后端也要忽略该字段,不能只靠前端。

### 2.3 新建与编辑的差异

| 项 | 新建 | 编辑 |
|---|---|---|
| 初始值 | 空表单加合理默认(如默认角色、启用) | 用当前行数据回填 |
| 必填 | 按业务必填,密码等必须填 | 密码等可选填 |
| 仅编辑出现 | — | 状态开关等 |
| 打开前 | 清空 `error` | 清空 `error` |
| 保存成功 | 关闭弹窗并刷新列表 | 关闭弹窗并刷新列表 |

### 2.4 删除确认

删除和清除类动作用 `ConfirmDialog`,不用 `window.confirm`,也不自己拼弹窗:

```tsx
<ConfirmDialog
  open={!!delId}
  onOpenChange={v => !v && setDelId(null)}
  onConfirm={handleDelete}
  description={t('users.delete_hint')}
  destructive
/>
```

- 危险动作要前后端双重保护:删自身、删系统角色等,按钮在前端 `disabled`,后端同样明确拒绝。
- 接口失败时把错误通过 `error` 传给 `ConfirmDialog`,弹窗保持打开。

### 2.5 多层弹窗叠加与大视图抽屉

公共 `Dialog` / `Drawer` / `ConfirmDialog` / `MediaPicker` 共用全局弹窗层级栈(`lib/dialog-stack.ts`),支持在弹窗或抽屉上层继续打开新弹层(无论 JSX 嵌套还是兄弟平铺):

- **自动按打开顺序分层**:第 1 层 Overlay/Content 为 `50 / 51`,每新增一层自动递增 `10`(第 2 层 `60 / 61`、第 3 层 `70 / 71`……),不依赖 JSX 声明顺序;业务页不要手写 `z-[70]` 等固定 `z-index` 魔数。
- **浮层自动抬升**:弹窗栈同步维护 CSS 变量 `--nx-floating-z`,`Select`、`Popover`、`DropdownMenu`、`Tooltip` 与 `DateTimeInput`(flatpickr) 始终高于当前最顶层弹层;`Toast` 位于 `z-[9000]`,锁屏 `LockScreen` 位于 `z-[9999]`。
- **顶层独占关闭**:按 `Escape` 或点击遮罩仅关闭最顶层弹层,下层保持打开且表单状态不丢失;点击上层弹层内容不会误触下层外部关闭。
- **遮罩视觉收敛**:第 1 层使用 `bg-black/50`,第 2 层及以上自动降为 `bg-black/30`,避免多层遮罩叠加发黑。
- **侧滑抽屉(`Drawer`)**:适合需要对照主列表查看或编辑的长内容大视图(`components/ui/drawer.tsx`),与 `Dialog` 同构提供 `DrawerHeader`/`DrawerBody`/`DrawerFooter`、`side="right" | "left"`、`size="sm" | "md" | "lg" | "xl" | "full"` 和 `maximizable`,窄屏自动满宽,并可与 `Dialog`/`ConfirmDialog` 混合叠加。
- **克制使用**:多层弹层适合「抽屉/编辑弹窗 → 媒体选择器 / 确认删除 / 子项快选」等场景,常规页面建议不超过 3 层;复杂多步骤流程仍优先使用独立页面(第 3 节)。
- **单层单表与卡片约束:**同一弹层同一可视面最多 1 张表;多维度对比用 `Tabs` 或二级叠层弹层。弹层内 Grid 卡片统一 `min-w-0`,详情键值使用 `DescriptionList` + `formatDateTime`/`formatDate`,避免嵌套滚动和多表互相挤压。

## 3. 独立编辑页/新建页

表单字段多(约 8 个以上)、含富文本或上传、分步骤、需要多个分区时,用页面而不是弹窗。基座没有现成实例,按下面的约定落地。

### 3.1 路由与入口

- 路径约定:列表 `/orders`,新建 `/orders/new`,编辑 `/orders/:id/edit`。
- 通过 `createApp({ extraRoutes })` 注入 `<Route>`;二开项目在 `frontend/src/pages/` 下放页面。
- 侧栏菜单只登记列表页;新建/编辑页从列表页的按钮跳转(`navigate`),不单独做菜单项。深链接进入已授权的二开路径时,页签系统应保留该路径对应的页面;二开仍需通过 `extraRouteLabels` 或 `RouteLabelsContext` 提供完整路径的标题,并验证关闭、刷新和返回行为。
- 带参数路径不会在侧栏高亮定位菜单(基座既有行为)。
- 不要把每个详情路径都注册成侧栏菜单;菜单授权控制入口可见性,接口仍必须单独鉴权。

### 3.2 页面结构

自上而下:

1. `PageHeader`:标题("新增 X"/"编辑 X"),右侧放"返回列表"次按钮。
2. 加载中用 `Spinner`;加载失败用 `Alert`,并提供返回。
3. 表单主体:一张白色卡片(`bg-white rounded-lg border border-gray-200 p-4 sm:p-6`),卡片内用 `FormField`、`Switch` 等,分区用小标题 `h3 text-sm font-semibold text-slate-700`,分区之间 `space-y-6`。
4. 底部操作条:右对齐,"取消"(`outline`)和"保存"(主按钮),保存中禁用。
5. 错误 `Alert` 放在操作条上方。

### 3.3 行为约定

- 新建与编辑复用同一个表单组件,以 `id` 是否存在区分;编辑进入时先请求详情再回填。
- 保存成功后返回列表,并让列表刷新:列表页用 `useOnTabActivate` 重新加载,或保存后直接导航回列表后由列表在挂载时加载。
- 有未保存修改时离开要拦截提示,用 `ConfirmDialog`。
- 一个路径对应一个页签,同一条记录的编辑页重复打开会复用页签;不同记录是不同路径,会各自开页签。表单状态随页签保留(keep-alive),关闭页签才丢弃,这点要在文案或交互上让用户有预期。
- 只有需求明确要求时才提供详情页或详情路径;“编辑”不自动意味着要再增加“查看”页面。
- 表单字段控件、必填、只读、错误规则与弹窗相同(见 2.2)。

### 3.4 弹窗还是页面

| 条件 | 选择 |
|---|---|
| 字段 ≤ 8 个,无富文本/上传/分区 | `Dialog`(`size="sm" \| "md"`) |
| 含表格/对比/宽视图且需临时放大 | `Dialog`(`size="xl" \| "2xl"` + `maximizable`) |
| 内容较长、需要和列表对照着看、改完立刻回到列表 | `Drawer`(`size="lg" \| "xl"`) |
| 字段多、分区多、有富文本或大文件上传 | 页面 |
| 需要保留草稿、可以分享链接给他人 | 页面 |
| 只是确认或单个值的修改 | `ConfirmDialog` 或 `Dialog`(`size="sm"`),不用页面 |

## 4. 文案与可访问性

- 所有可见文案走 `t('模块.键')`,新增键五种语言(zh-CN、en、zh-TW、es、vi)都要补,按模块放在 `contexts/messages/*.ts`。
- 通用文案复用 `common.*`、`logs.*`(重置/查询/分页)、`table.*`,不重复造键。
- 图标按钮必须有 `label`;表单控件必须有可访问名称(`FormField` 的 label 或 `aria-label`)。
- 错误用 `Alert`(错误自动 `role=alert`),成功和提示用 `variant` 区分。
- 操作后的轻反馈(如"已复制")用 `useToast`;表单字段错误仍然用 `Alert`,不要用 toast。

## 5. 二开边界与接口约定

### 5.1 二开扩展边界

- 二开业务后端放在二开项目自身的 `internal/` 或公开业务包中,只能通过底座公开的 `go-nx-admin/app` 接口接入;不要 import 底座 `backend/internal/`。
- 业务 API 通过 `app.Options.ExtraRoutes` 注入;公开接口才使用 `ExtraPublicRoutes`,不要为了省事绕过 JWT/Casbin。
- 新增业务权限同时维护 `ExtraPermissions` 与 `ExtraPermissionExpand`;权限 key 使用 `资源:操作`,路径参数使用 `[^/]+`。
- 前端业务资源、路由和标题通过 `createApp({ extraResources, extraRoutes, extraRouteLabels })` 注入;业务页面放在二开项目自己的 `frontend/src/pages/`。
- 菜单可见性不等于接口授权。列表页隐藏某个按钮不能替代后端权限检查,后端每个读写接口都必须独立鉴权。
- 删除或修改路由、权限 key、资源名时,同步检查菜单、权限定义、权限展开、前端资源和页签标题,不要只改一层。

### 5.2 推荐 API 响应结构

二开列表接口优先使用与 `DataTable`/data provider 对齐的结构:

```json
{
  "data": [],
  "total": 100
}
```

- 服务端分页列表返回 `data` 和 `total`;`total` 是当前筛选条件下的总数。
- 一次性返回的角色、菜单等小列表只返回 `data`,页面不传分页参数。
- 详情接口返回单个对象;只有需求明确需要详情页面或详情弹窗时才提供,不要因有 `id` 字段自动增加“按 ID 查看”入口。
- 新建、编辑成功后返回已保存对象或明确的成功状态,不要让页面猜测响应结构。
- 批量操作返回逐 ID 的成功/失败结果,页面据此清理成功选中项并展示失败汇总;不要把部分失败伪装成全成功。
- 错误响应遵循底座通用错误策略:内部原因写日志,响应不回显数据库、驱动或堆栈信息;业务校验错误才返回可操作的业务文案。

### 5.3 二开 CRUD 最小模板

新建二开列表页可按下面的骨架开始,再按需求删减区域;不要在骨架之外自行增加“按 ID 查看”区块:

```tsx
<div className="space-y-4">
  <PageHeader
    title={t('orders.title')}
    primaryActions={
      <Button size="sm" onClick={openCreate}>
        {t('orders.create')}
      </Button>
    }
    secondaryActions={
      <Button size="sm" variant="outline" onClick={reload} disabled={loading}>
        {t('common.refresh')}
      </Button>
    }
  />

  {error && <Alert>{error}</Alert>}

  <FilterBar onQuery={applyFilters} onReset={resetFilters}>
    <FilterField>
      <Input aria-label={t('orders.keyword')} value={filters.keyword} onChange={...} />
    </FilterField>
  </FilterBar>

  <DataTable
    storageKey="orders"
    columns={columns}
    data={items}
    page={page}
    pageSize={pageSize}
    total={total}
    onPageChange={setPage}
    selectable
    selectedKeys={selected}
    onSelectionChange={setSelected}
    batchActions={batchActions}
    stickyEnd={1}
  />
</div>
```

- `columns` 中操作列使用 `IconButton`,状态使用 `Badge`,操作列设置 `required: true`。
- 批量动作使用 `useBatch`;详情、编辑和删除是否存在必须由需求决定,不能因为列表有 `id` 就默认加入查看按钮。
- 新增、编辑和删除分别遵循第 2 节;字段较多时才升级为第 3 节的独立页面。

### 5.4 表单媒体字段

- 需要上传或复用历史上传文件的表单使用公共 `MediaPicker`,不要在业务页重复实现媒体列表、上传请求或选择弹层。
- `MediaPicker` 通过 `onSelect(media)` 返回媒体选择值 (`id`、`url`、`original_name`、`size`、`type`);表单按业务需要保存 `media.id`、`media.url` 或其他明确字段,不要把整个对象未经设计直接序列化进业务模型。
- 通过 `type` 限制允许的媒体类型;图片、视频和普通文件字段不要默认互相混用。上传仍由后端白名单、MIME 嗅探和权限控制决定,前端筛选不是安全边界。
- 媒体选择器由公共 `Dialog` 多层弹窗栈自动置于父级弹窗之上(见 2.5 节);业务页不要手写 `z-index` 或用低层级容器包住它。
- 选择媒体成功后关闭选择器并回填表单;上传失败保留选择器和表单上下文,显示通用错误文案,避免重复提交。
- 媒体管理页负责删除、批量操作和全量管理;表单中的媒体选择只负责上传/复用和回填,不要把删除历史媒体混入选择流程。

#### 5.4.1 字段级媒体控件

- 表单媒体字段统一使用 `MediaField`,不要在业务页重复实现预览、选择、更换和清除。
- `MediaField` 内部复用 `MediaPicker`;业务页只传 `value`、`onChange`、媒体类型和字段标题。
- 未选择时显示“选择媒体”,已选择时显示“更换媒体”;图片显示缩略图,文件/视频显示类型图标。
- 清除使用缩略图右上角圆形按钮,必须有 `aria-label`/`title`;清除只修改表单值,不删除媒体库中的历史记录。
- 预览地址统一通过 `media-url.ts` 的 `normalizeMediaUrl` 归一化,支持 `uploads/...`、`/uploads/...`、`http(s)://...`;未知格式返回无预览占位。
- `MediaPicker` 通过公共 `Dialog` 层级栈自动高于父级弹窗;业务页不要另写临时 `z-index`。
- 业务表单只提交 `media.id`、`media.url` 或明确的业务字段,不要把完整媒体对象未经设计直接序列化进业务模型。
- `logo`、`icon`、`cover` 等字段名属于二开业务语义,不进入底座组件命名和组件内部逻辑。

```tsx
const [pickerOpen, setPickerOpen] = useState(false)
const [cover, setCover] = useState<MediaPickerValue | null>(null)

<Button type="button" variant="outline" onClick={() => setPickerOpen(true)}>
  {cover ? cover.original_name : t('orders.choose_cover')}
</Button>
<MediaPicker
  open={pickerOpen}
  onOpenChange={setPickerOpen}
  type="image"
  onSelect={setCover}
/>
```

表单保存时只提交业务需要的稳定值,例如 `cover_id: cover?.id ?? null`。

## 6. 新页面检查清单

提交前对照:

- [ ] 页头用 `PageHeader`,没有自己写 `h2`。
- [ ] 主动作和辅助动作分别使用 `primaryActions`/`secondaryActions`;简单旧页面可继续使用 `actions`;没有自己手写分隔线。
- [ ] 页面级刷新/导出/上传/备份在 `PageHeader.secondaryActions`,`DataTable.toolbar` 只放表格专属附加动作。
- [ ] 分页语境内的自定义控件使用 `DataTable.paginationToolbar`,没有复制或重写分页 footer。
- [ ] 搜索区用 `FilterBar`,筛选在后端完成,"查询/重置/回车"都能用。
- [ ] 列表用 `DataTable`,有 `storageKey`,列设置能用,操作列 `required`;有操作列的表设 `stickyEnd={1}`,列多的表按需设 `stickyStart`。
- [ ] 排序只在业务有稳定排序语义且后端/数据源真实支持时启用;使用 `sortable` + 受控 `sort`/`onSortChange`,没有自绘排序图标。
- [ ] 服务端排序字段经过白名单映射,排序方向只允许 `asc`/`desc`,没有把请求字段直接拼接 SQL。
- [ ] 排序与筛选、分页联动时回到第 1 页,旧请求不会覆盖新排序结果;不支持排序的列没有排序图标。
- [ ] 行内状态用 `Badge`,图标按钮用 `IconButton` 带 `label`。
- [ ] 批量操作走 `useBatch`,不可操作的行用 `isRowDisabled`。
- [ ] 新建/编辑表单用 `FormField`,布尔值用 `Switch`,下拉用 `Select`,勾选用 `Checkbox`。
- [ ] 删除用 `ConfirmDialog`,危险动作前后端双重保护。
- [ ] 没有原生 `<select>`、`<input type=checkbox>`、`window.confirm`、手写错误 `<p>`、手写标签 `<span>`。
- [ ] 文案五种语言都补了。
- [ ] 窄屏(约 600px)下搜索区自动换行,表格横向滚动,弹窗不溢出。
- [ ] 新增权限同时维护 `permissions.go` 定义与展开(见 `AGENTS.md` 权限维护)。
- [ ] 二开后端只通过公开 `app` 扩展点接入,前端通过 `createApp` 扩展点接入,没有 import 底座 `backend/internal/`。
- [ ] 列表接口遵循 `data`/`total` 约定;批量接口能表达逐 ID 的部分失败。
- [ ] 保存、删除、批量和查询期间防重复提交,旧请求不会覆盖新查询结果。
- [ ] 5xx/数据库错误没有直接展示内部错误原文。
- [ ] 没有需求时没有增加“按 ID 查看”、详情卡片、列表内详情展开或额外详情区块。
- [ ] 只有需求明确要求时才增加详情页、查看按钮或 ID 精确筛选;三者不能互相推导。
- [ ] 可选运行 `npm run lint:layout` 静态检查,无原生控件、弹层外壳回退、手写 sticky 或粘性列越界等违规。
- [ ] 完成 `1280px / 768px / 390px` × `LTR / RTL` 五维几何验收:按钮文案零竖排,页面无外层视口空白横向溢出,弹层无头尾与正文双滚动条,KeepAlive 多 Tab 切换互不抢改 URL。

## 7. 现有页面对照

| 页面 | 搜索区 | 批量 | 分页 | 编辑方式 | 粘性列 |
|---|---|---|---|---|---|
| `users` | 用户名、角色 | 启用/禁用/删除 | 前端不分页(接口返回全部,支持筛选参数) | 弹窗 | 首 2 + 尾 1 |
| `roles` | 无 | 删除 | 无 | 弹窗 + 授权弹窗 | 尾 1 |
| `menus` | 无 | 无 | 无 | 弹窗(树形 `DataTable`) | 尾 1 |
| `apis` | 内联新增表单 | 删除 | 无 | 行内表单 | 尾 1 |
| `audit-logs` | 操作人、路径、方法、IP、起止时间 | 无 | 服务端 | 只读 | 无 |
| `login-logs` | 用户名、状态、IP、起止时间 | 无 | 服务端 | 只读 | 无 |
| `media` | 分类 Tabs | 删除 | 前端页码 | 上传 + 确认 | 无 |
| `system-config` | 无 | 无 | 无 | 整页表单 | 无 |

`system-config` 是现有唯一的整页表单:`PageHeader` + 保存按钮在右上、分组卡片、`FormField`。做独立编辑页时可参考它的卡片分区,但保存操作条按 3.2 放在底部。
