import React, { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { api } from '../../lib/api'
import { ApiItem } from '../../types'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Alert } from '../../components/ui/alert'
import { IconButton } from '../../components/ui/icon-button'
import { PageHeader } from '../../components/ui/page-header'
import { Select } from '../../components/ui/select'
import { useI18n } from '../../contexts/i18n-context'
import { DataTable, type DataTableColumn } from '../../components/ui/data-table'
import { Spinner } from '../../components/ui/spinner'
import { useBatch, BatchSummary, batchDelete } from '../../hooks/use-batch'
import { hasPermission, useMyPermissionsState } from '../../dashboard/permissions'

const builtinNames: Record<string, [string, string]> = {
  'GET /api/v1/auth/me': ['当前用户', 'me'], 'POST /api/v1/auth/password': ['修改密码', 'password'],
  'POST /api/v1/auth/logout': ['注销登录', 'logout'], 'GET /api/v1/auth/menus': ['我的菜单', 'menus'],
  'GET /api/v1/auth/my-ip': ['我的IP', 'ip'], 'POST /api/v1/auth/mfa/setup': ['配置MFA', 'setup'],
  'POST /api/v1/auth/mfa/enable': ['启用MFA', 'enable'], 'POST /api/v1/auth/mfa/disable': ['关闭MFA', 'disable'],
}

export const ApisPage: React.FC = () => {
  const { t } = useI18n()
  const { granted, loaded: permsLoaded } = useMyPermissionsState()
  const canList = permsLoaded && hasPermission(granted, 'apis:list')
  const canCreate = permsLoaded && hasPermission(granted, 'apis:create')
  const canDelete = permsLoaded && hasPermission(granted, 'apis:delete')
  const [items, setItems] = useState<ApiItem[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ group: '默认', name: '', path: '/api/v1/', method: 'GET', description: '' })
  const load = () => api.get<{ data: ApiItem[] }>('/apis').then(res => setItems(res.data))
    .catch(() => setError(t('apis.failed'))).finally(() => setLoading(false))
  useEffect(() => {
    if (!canList) {
      setItems([])
      setSelected([])
      return
    }
    void load()
  }, [canList])
  const [selected, setSelected] = useState<number[]>([])
  const batch = useBatch(succeeded => {
    setSelected(prev => prev.filter(id => !succeeded.includes(id)))
    load()
  })

  const create = async () => {
    if (!form.name || !form.path) { setError(t('apis.required')); return }
    setError('')
    try {
      await api.post('/apis', form)
      setForm({ group: '默认', name: '', path: '/api/v1/', method: 'GET', description: '' })
      await load()
    } catch { setError(t('apis.failed')) }
  }

  const remove = async (id: number) => {
    setError('')
    try { const item = items.find(row => row.id === id); await api.del(`/apis/${id}`, item ? { version: item.version } : undefined); await load() }
    catch { setError(t('apis.failed')) }
  }
  const groupLabel = (group: string) => group === '默认' ? t('apis.default_group') : group === '认证' ? t('apis.auth_group') : group
  const nameLabel = (item: ApiItem) => {
    const builtin = builtinNames[`${item.method} ${item.path}`]
    return builtin && item.name === builtin[0] ? t(`apis.builtin.${builtin[1]}`) : item.name
  }

  if (!permsLoaded) {
    return (
      <div className="space-y-3">
        <PageHeader title={t('apis.title')} />
        <Spinner label={t('common.loading')} />
      </div>
    )
  }

  if (!canList) {
    return (
      <div className="space-y-3">
        <PageHeader title={t('apis.title')} />
        <Alert>{t('ui.no_permission')}</Alert>
      </div>
    )
  }

  const columns: DataTableColumn<ApiItem>[] = [
    { key: 'group', title: t('apis.group'), label: t('apis.group'), render: i => groupLabel(i.group) },
    { key: 'name', title: t('apis.name'), label: t('apis.name'), render: i => nameLabel(i) },
    { key: 'path', title: t('apis.path'), label: t('apis.path'), render: i => <code dir="ltr" className="text-xs">{i.path}</code> },
    { key: 'method', title: t('apis.method'), label: t('apis.method'), render: i => <code dir="ltr" className="text-xs">{i.method}</code> },
    ...(canDelete ? [{
      key: 'actions',
      title: t('common.actions'),
      required: true,
      align: 'right' as const,
      render: (i: ApiItem) => (
        <IconButton tone="danger" label={t('common.delete')} onClick={() => void remove(i.id)}><Trash2 className="w-4 h-4" /></IconButton>
      ),
    }] : []),
  ]

  return (
    <div className="space-y-3">
      <PageHeader title={t('apis.title')} />
      {error && <Alert>{error}</Alert>}
      {canCreate && (
        <div className="bg-white rounded-lg border border-gray-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <Input aria-label={t('apis.group')} value={form.group === '默认' ? t('apis.default_group') : form.group} onChange={e => setForm(f => ({ ...f, group: e.target.value }))} placeholder={t('apis.group')} />
          <Input aria-label={t('apis.name')} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={t('apis.name')} />
          <Input dir="ltr" aria-label={t('apis.path_pattern')} value={form.path} onChange={e => setForm(f => ({ ...f, path: e.target.value }))} placeholder={t('apis.path_pattern')} />
          <Select
            aria-label={t('apis.method')}
            className="min-w-0"
            value={form.method}
            onValueChange={method => setForm(f => ({ ...f, method }))}
            options={[...['GET', 'POST', 'PUT', 'DELETE'].map(m => ({ value: m, label: m })), { value: '.*', label: t('apis.all_methods') }]}
          />
          <Input aria-label={t('apis.description')} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder={t('apis.description')} />
          <Button onClick={create}><Plus className="w-4 h-4 me-1" />{t('common.create')}</Button>
        </div>
      )}
      <BatchSummary text={batch.summary} />
      <DataTable<ApiItem>
        storageKey="apis"
        stickyEnd={canDelete ? 1 : 0}
        rows={items}
        rowKey={i => i.id}
        loading={loading}
        selectable={canDelete}
        selectedKeys={selected}
        onSelectionChange={keys => setSelected(keys as number[])}
        batchActions={({ selectedKeys }) => (
          canDelete ? <Button size="sm" variant="destructive" onClick={() => batch.request({ labelKey: 'batch.delete', confirmKey: 'batch.confirm_delete', destructive: true, ...batchDelete('/apis') }, selectedKeys as number[])}>{t('batch.delete')}</Button> : null
        )}
        emptyText={t('common.no_data')}
        columns={columns}
      />
      {batch.dialog}
    </div>
  )
}
