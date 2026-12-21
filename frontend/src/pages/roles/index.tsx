import React, { useEffect, useState, useCallback } from 'react'
import { Plus, Pencil, Trash2, Shield, Menu as MenuIcon, Route, ChevronRight } from 'lucide-react'
import { api } from '../../lib/api'
import { useI18n } from '../../contexts/i18n-context'
import { Menu, Role } from '../../types'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { DataTable, type DataTableColumn } from '../../components/ui/data-table'
import { Badge } from '../../components/ui/badge'
import { PageHeader } from '../../components/ui/page-header'
import { Alert } from '../../components/ui/alert'
import { Spinner } from '../../components/ui/spinner'
import { Checkbox } from '../../components/ui/checkbox'
import { FormField } from '../../components/ui/form-field'
import { ConfirmDialog } from '../../components/ui/confirm-dialog'
import { IconButton } from '../../components/ui/icon-button'
import { useBatch, BatchSummary, batchDelete } from '../../hooks/use-batch'
import { hasPermission, useMyPermissionsState } from '../../dashboard/permissions'

export const RolesPage: React.FC = () => {
  const { t, routeLabel } = useI18n()
  const { granted, loaded: permsLoaded } = useMyPermissionsState()
  const canList = permsLoaded && hasPermission(granted, 'roles:list')
  const canCreate = permsLoaded && hasPermission(granted, 'roles:create')
  const canEdit = permsLoaded && hasPermission(granted, 'roles:edit')
  const canDelete = permsLoaded && hasPermission(granted, 'roles:delete')
  const canMenus = permsLoaded && hasPermission(granted, 'roles:menus')
  const canListMenus = permsLoaded && hasPermission(granted, 'menus:list')
  const canPermissions = permsLoaded && hasPermission(granted, 'roles:permissions')
  const hasActions = canMenus || canPermissions || canEdit || canDelete
  const translated = (key: string, fallback: string) => {
    const value = t(key)
    return value === key ? fallback : value
  }
  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [dialog, setDialog] = useState<{ open: boolean; mode: 'create' | 'edit'; role?: Role }>({ open: false, mode: 'create' })
  const [delId, setDelId] = useState<number | null>(null)
  const [delErr, setDelErr] = useState('')
  const [form, setForm] = useState({ name: '', slug: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [menus, setMenus] = useState<Menu[]>([])
  const [menuDialogRole, setMenuDialogRole] = useState<Role | null>(null)
  const [menuDialogError, setMenuDialogError] = useState('')
  const [checkedMenus, setCheckedMenus] = useState<Set<number>>(new Set())
  const [policyDialogRole, setPolicyDialogRole] = useState<Role | null>(null)
  const [policyDialogError, setPolicyDialogError] = useState('')
  const [policyPermissionDefs, setPolicyPermissionDefs] = useState<Array<{key:string;name:string;group:string}>>([])
  const [checkedPerms, setCheckedPerms] = useState<Set<string>>(new Set())
  const [rolePerms, setRolePerms] = useState<Set<string>>(new Set())
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<number[]>([])

  const fetchRoles = useCallback(async () => {
    setLoadFailed(false)
    try {
      const res = await api.get<{ data: Role[] }>('/roles')
      setRoles(res.data)
    } catch {
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!canList) {
      setRoles([])
      setSelected([])
      return
    }
    void fetchRoles()
  }, [canList, fetchRoles])

  const batch = useBatch(succeeded => {
    setSelected(prev => prev.filter(id => !succeeded.includes(id)))
    void fetchRoles()
  })

  const fetchMenus = useCallback(async () => {
    const res = await api.get<{ data: Menu[] }>('/menus')
    setMenus(res.data)
  }, [])

  const openCreate = () => {
    setForm({ name: '', slug: '' })
    setError('')
    setDialog({ open: true, mode: 'create' })
  }

  const openEdit = (role: Role) => {
    setForm({ name: role.name, slug: role.slug })
    setError('')
    setDialog({ open: true, mode: 'edit', role })
  }

  const handleSave = async () => {
    if (!form.name || !form.slug) { setError(t('roles.name_slug_required')); return }
    setSaving(true)
    try {
      if (dialog.mode === 'create') {
        await api.post('/roles', form)
      } else {
    await api.put(`/roles/${dialog.role!.id}`, { ...form, version: dialog.role!.version })
      }
      setDialog({ open: false, mode: 'create' })
      fetchRoles()
    } catch {
      setError(t('roles.failed'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!delId) return
    try {
    const role = roles.find(item => item.id === delId)
    await api.del(`/roles/${delId}`, role ? { version: role.version } : undefined)
      setSelected(prev => prev.filter(id => id !== delId))
      setDelId(null)
      setDelErr('')
      fetchRoles()
    } catch {
      setDelErr(t('roles.failed'))
    }
  }

  const flattenMenus = (items: Menu[], depth = 0): Array<Menu & { depth: number }> => {
    return items.flatMap(item => [
      { ...item, depth },
      ...(item.children?.length ? flattenMenus(item.children, depth + 1) : []),
    ])
  }

  const openMenuDialog = async (role: Role) => {
    setMenuDialogError('')
    setMenuDialogRole(role)
    try {
      if (canListMenus && menus.length === 0) {
        await fetchMenus()
      }
      const res = await api.get<{ data: number[] }>(`/roles/${role.id}/menus`)
      setCheckedMenus(new Set(res.data))
    } catch {
      setMenuDialogError(t('ui.request_failed'))
    }
  }

  const saveRoleMenus = async () => {
    if (!menuDialogRole) return
    setMenuDialogError('')
    try {
      await api.put(`/roles/${menuDialogRole.id}/menus`, { menu_ids: Array.from(checkedMenus) })
      setMenuDialogRole(null)
    } catch {
      setMenuDialogError(t('roles.failed'))
    }
  }

  const openPolicyDialog = async (role: Role) => {
    setPolicyDialogError('')
    try {
      const res = await api.get<{ permissions: Array<{key:string;name:string;group:string}>; granted: string[] }>(`/roles/${role.slug}/permissions`)
      setPolicyPermissionDefs(res.permissions || [])
      setCheckedPerms(new Set(res.granted || []))
      setRolePerms(new Set(res.granted || []))
      setCollapsedGroups(new Set((res.permissions || []).map(p => p.group || '其他')))
      setPolicyDialogRole(role)
    } catch {
      setLoadFailed(true)
    }
  }

  const togglePerm = (key: string) => {
    setCheckedPerms(prev => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
  }

  const toggleGroup = (group: string) => {
    const keys = policyPermissionDefs.filter(p => (p.group || '其他') === group).map(p => p.key)
    const allChecked = keys.every(k => checkedPerms.has(k))
    setCheckedPerms(prev => {
      const next = new Set(prev)
      if (allChecked) {
        keys.forEach(k => next.delete(k))
      } else {
        keys.forEach(k => next.add(k))
      }
      return next
    })
  }

  const groupCheckState = (group: string): 'all' | 'none' | 'some' => {
    const keys = policyPermissionDefs.filter(p => (p.group || '其他') === group).map(p => p.key)
    const checked = keys.filter(k => checkedPerms.has(k)).length
    if (checked === 0) return 'none'
    if (checked === keys.length) return 'all'
    return 'some'
  }

  const toggleGroupExpand = (group: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev)
      next.has(group) ? next.delete(group) : next.add(group)
      return next
    })
  }

  const savePolicies = async () => {
    if (!policyDialogRole) return
    setPolicyDialogError('')
    try {
      await api.put(`/roles/${policyDialogRole.slug}/permissions`, { keys: Array.from(checkedPerms) })
      setPolicyDialogRole(null)
    } catch {
      setPolicyDialogError(t('roles.failed'))
    }
  }

  const groupedPerms = policyPermissionDefs.reduce<Record<string, typeof policyPermissionDefs>>((acc, p) => {
    const g = p.group || '其他'
    if (!acc[g]) acc[g] = []
    acc[g].push(p)
    return acc
  }, {})

  if (!permsLoaded) {
    return (
      <div className="space-y-3">
        <PageHeader title={t('roles.title')} />
        <Spinner label={t('common.loading')} />
      </div>
    )
  }

  if (!canList) {
    return (
      <div className="space-y-3">
        <PageHeader title={t('roles.title')} />
        <Alert>{t('ui.no_permission')}</Alert>
      </div>
    )
  }

  const columns: DataTableColumn<Role>[] = [
    { key: 'id', title: 'ID', className: 'text-gray-500' },
    { key: 'name', title: t('roles.name'), label: t('roles.name'), className: 'font-medium' },
    { key: 'slug', title: t('roles.slug'), label: t('roles.slug'), render: r => <Badge className="font-mono"><bdi dir="ltr">{r.slug}</bdi></Badge> },
    { key: 'type', title: t('roles.type'), label: t('roles.type'), render: r => r.is_system ? (
      <Badge variant="warning"><Shield className="w-3 h-3" />{t('roles.system')}</Badge>
    ) : <span className="text-xs text-gray-400">{t('roles.custom')}</span> },
    ...(hasActions ? [{
      key: 'actions',
      title: t('common.actions'),
      required: true,
      align: 'right' as const,
      render: (r: Role) => (
        <div className="flex items-center justify-end gap-1">
          {canMenus && <IconButton tone="success" label={t(r.is_system ? 'roles.system_menus' : 'roles.menu_grants')} disabled={r.is_system} onClick={() => void openMenuDialog(r)}><MenuIcon className="w-4 h-4" /></IconButton>}
          {canPermissions && <IconButton tone="primary" label={t(r.is_system ? 'roles.system_permissions' : 'roles.permissions')} disabled={r.is_system} onClick={() => void openPolicyDialog(r)}><Route className="w-4 h-4" /></IconButton>}
          {canEdit && <IconButton tone="primary" label={t('roles.edit')} onClick={() => openEdit(r)}><Pencil className="w-4 h-4" /></IconButton>}
          {canDelete && <IconButton tone="danger" label={t('common.delete')} disabled={r.is_system} onClick={() => { setDelId(r.id); setDelErr('') }}><Trash2 className="w-4 h-4" /></IconButton>}
        </div>
      ),
    }] : []),
  ]

  return (
    <div className="space-y-3">
      <PageHeader
        title={t('roles.title')}
        actions={canCreate ? <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 me-1" />{t('roles.create')}</Button> : undefined}
      />
      {loadFailed && <Alert>{t('ui.request_failed')}</Alert>}

      <BatchSummary text={batch.summary} />
      <DataTable<Role>
        storageKey="roles"
        stickyEnd={hasActions ? 1 : 0}
        rows={roles}
        rowKey={r => r.id}
        loading={loading}
        selectable={canDelete}
        selectedKeys={selected}
        onSelectionChange={keys => setSelected(keys as number[])}
        isRowDisabled={r => r.is_system}
        batchActions={({ selectedKeys }) => (
          canDelete ? <Button size="sm" variant="destructive" onClick={() => batch.request({ labelKey: 'batch.delete', confirmKey: 'batch.confirm_delete', destructive: true, ...batchDelete('/roles') }, selectedKeys as number[])}>{t('batch.delete')}</Button> : null
        )}
        emptyText={t('common.no_data')}
        columns={columns}
      />
      {batch.dialog}

      <Dialog open={dialog.open} onOpenChange={v => !v && setDialog(p => ({ ...p, open: false }))}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>{dialog.mode === 'create' ? t('roles.create') : t('roles.edit')}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <FormField label={t('roles.name')}>{id => (
              <Input id={id} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={t('roles.name_hint')} />
            )}</FormField>
            <FormField label={t('roles.slug')} hint={t('roles.slug_help')}>{id => (
              <Input id={id} value={form.slug} disabled={dialog.mode === 'edit'} onChange={e => setForm(f => ({ ...f, slug: e.target.value }))} placeholder={t('roles.slug_hint')} />
            )}</FormField>
            {error && <Alert>{error}</Alert>}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog({ open: false, mode: 'create' })}>{t('common.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? t('roles.saving') : t('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!delId}
        onOpenChange={v => { if (!v) { setDelId(null); setDelErr('') } }}
        onConfirm={handleDelete}
        description={t('roles.delete_hint')}
        error={delErr}
        destructive
      />

      <Dialog open={!!menuDialogRole} onOpenChange={v => !v && setMenuDialogRole(null)}>
        <DialogContent size="md">
          <DialogHeader><DialogTitle>{t('roles.menu_grants_title').replace('{name}', menuDialogRole?.name || '')}</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            {menuDialogError && <Alert>{menuDialogError}</Alert>}
            <div className="border rounded-md p-2 space-y-1">
              {flattenMenus(menus).map(menu => (
                <label key={menu.id} className="flex flex-wrap items-center gap-2 text-sm rounded px-2 py-1.5 hover:bg-gray-50" style={{ paddingInlineStart: 8 + menu.depth * 20 }}>
                  <Checkbox
                    aria-label={routeLabel(menu.path, menu.name)}
                    checked={checkedMenus.has(menu.id)}
                    onCheckedChange={on => setCheckedMenus(prev => {
                      const next = new Set(prev)
                      on ? next.add(menu.id) : next.delete(menu.id)
                      return next
                    })}
                  />
                  <span className="min-w-0 break-words">{routeLabel(menu.path, menu.name)}</span>
                  {menu.path && <code dir="ltr" className="text-xs text-gray-400 break-all">{menu.path}</code>}
                </label>
              ))}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMenuDialogRole(null)}>{t('common.cancel')}</Button>
            <Button onClick={saveRoleMenus}>{t('roles.save_grants')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!policyDialogRole} onOpenChange={v => !v && setPolicyDialogRole(null)}>
        <DialogContent size="md">
          <DialogHeader><DialogTitle>{t('roles.permissions_title').replace('{name}', policyDialogRole?.name || '')}</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            {policyDialogError && <Alert>{policyDialogError}</Alert>}
            <div className="border rounded-md">
              {Object.entries(groupedPerms).map(([group, items]) => {
                const gs = groupCheckState(group)
                const collapsed = collapsedGroups.has(group)
                return (
                  <div key={group}>
                    <label className="flex flex-wrap items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-100 text-xs font-medium text-gray-500 hover:bg-gray-100 cursor-pointer">
                      <button type="button" aria-label={t(collapsed ? 'roles.expand_group' : 'roles.collapse_group')} onClick={() => toggleGroupExpand(group)}
                        className="p-0.5 rounded hover:bg-gray-200">
                        <ChevronRight className={`w-3.5 h-3.5 transition-transform ${collapsed ? 'rtl:rotate-180' : 'rotate-90'}`} />
                      </button>
                      <Checkbox
                        aria-label={items.every(item => !item.group) ? t('roles.other_group') : translated(`permission_groups.${group}`, group)}
                        checked={gs === 'some' ? 'indeterminate' : gs === 'all'}
                        onCheckedChange={() => toggleGroup(group)} />
                      <span className="min-w-0 break-words">{items.every(item => !item.group) ? t('roles.other_group') : translated(`permission_groups.${group}`, group)}</span>
                      <code className="text-xs text-gray-400 ms-auto break-all">{t('roles.item_count').replace('{count}', String(items.length))}</code>
                    </label>
                    {!collapsed && items.map(perm => (
                      <label key={perm.key} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm hover:bg-gray-50 border-b border-gray-100 last:border-0 cursor-pointer">
                        <Checkbox
                          aria-label={translated(`permissions.${perm.key}`, perm.name)}
                          checked={checkedPerms.has(perm.key)}
                          onCheckedChange={() => togglePerm(perm.key)}
                          className="ms-11" />
                        <span className="min-w-0 break-words">{translated(`permissions.${perm.key}`, perm.name)}</span>
                        <code dir="ltr" className="text-xs text-gray-400 ms-auto break-all">{perm.key}</code>
                      </label>
                    ))}
                  </div>
                )
              })}
            </div>
          </DialogBody>
          <DialogFooter
            start={(
              <>
                <span>{t('roles.selected_count').replace('{count}', String(checkedPerms.size))}</span>
                <button type="button" onClick={() => checkedPerms.size > 0 && setCheckedPerms(new Set())} className="text-gray-500 hover:text-gray-700">{t('roles.clear_selection')}</button>
              </>
            )}
          >
            <Button variant="outline" onClick={() => setPolicyDialogRole(null)}>{t('common.cancel')}</Button>
            <Button onClick={savePolicies}>{t('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
