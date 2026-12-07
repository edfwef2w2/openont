# src/ui — LuCI-markup components

Pages must render the DOM LuCI 24.10 produced, because the styling is the
legacy theme CSS (`src/theme/legacy`). Use these instead of hand-written markup.

## cbi.tsx

```ts
CbiMap(props: { title?, descr?, id?, children })          // div.cbi-map > h2 + div.cbi-map-descr
CbiSection(props: { title?, descr?, id?, class?, children }) // div.cbi-section > h3 + descr + div.cbi-section-node
CbiValue(props: { label?, description?, for?, last?, class?, children }) // div.cbi-value row
TextInput(props: { value, onInput?, onChange?, type?: 'text'|'number'|'password', id?,
                   placeholder?, disabled?, readonly?, size?, class?, invalid?: string|null })
Select(props: { value, options: (string | [value, label])[], onChange?, id?, disabled?, invalid? })
Checkbox(props: { checked, onChange?, id?, disabled?, label? })   // div.cbi-checkbox
DynList(props: { values: string[], onChange, placeholder?, check?: (v) => string|null, id? })
Button(props: { kind?: 'apply'|'save'|'reset'|'add'|'edit'|'remove'|'negative'|'positive'|'action'|'neutral',
                busy?, important?, ...button attrs })
PageActions(props: { onApply?, onSave?, onReset?, disabled? }) // handlers may return a promise -> spinner
CbiTable<R>(props: { title?, descr?, columns: { title, cell(row, i), key? }[], rows, rowKey?,
                     actions?(row, i), empty?, onAdd?, addLabel? })
CbiTabs(props: { tabs: { name, title, content: () => JSX }[], initial?, onChange? }) // ul.cbi-tabmenu
```

`invalid` takes the message from `validate()` (validate.ts): the field gets
`cbi-input-invalid` and a hover tooltip (tooltip.ts, installed in main.tsx).

```tsx
<CbiMap title={t('System')} descr={t('Here you can configure the basic aspects of your device.')}>
  <CbiSection title={t('System Properties')}>
    <CbiValue label={t('Hostname')} for="hostname">
      <TextInput id="hostname" value={host()} onInput={setHost} invalid={validate(host(), dt.required, dt.hostname)} />
    </CbiValue>
  </CbiSection>
  <PageActions onApply={() => rpc.sysHostname(host())} onReset={load} />
</CbiMap>
```

## CrudTable.tsx

Port of `openont/crud-table.js`; same config shape, rows/ctx passed as props:

```tsx
<CrudTable
  title={t('Port Mapping')} sectionTitle={t('Rules')}
  rows={data().items} ctx={{ groups: data().groups }}
  columns={[{ key: 'name', label: t('Name') }, { label: t('Target'), format: (r) => `${r.dest_ip}:${r.dest_port}` }]}
  toolbar={{ add: true, filterEnabled: true, search: true, searchKeys: ['name', 'dest_ip'] }}
  fields={[{ key: 'dest_ip', label: t('Internal IP') }, { key: 'src_group', label: t('Allow-access IP'),
           type: 'select', optionsFrom: 'groups', emptyLabel: t('Any') }]}
  defaults={{ proto: 'tcp', enabled: 1 }}
  actions={{ save: (v) => rpc.portmapAdd(...), delete: (r) => rpc.portmapDel(r.name),
             enable: (r) => rpc.portmapToggle(r.name, true), disable: (r) => rpc.portmapToggle(r.name, false) }}
  rowActions={[{ id: 'edit' }, { id: 'copy' }, { id: 'toggle' }, { id: 'delete', confirm: (r) => t('Delete %s?', r.name) }]}
  afterFields={(widgets, api) => <div class="cbi-section-descr">…</div>}
  reload={refetch}
/>
```

`afterFields` returns JSX (the old version appended to editBox); `widgets` are
the live inputs by key, so listeners can be attached. `reload` replaces
`location.reload()` (it is the fallback when omitted).

## modal.tsx / notify.tsx / indicators.tsx / tooltip.ts

```ts
showModal(title, body, cls?, onHide?); hideModal();
confirm(message, { title?, ok?, okKind?, cancel? }): Promise<boolean>; alert(message, title?)
addNotification(title, body, ...classes): id; addTimeLimitedNotification(title, body, ms?, ...classes)
removeNotification(id); clearNotifications(); notifyError(e, title?)
```

Notifications and modals are cleared on every route change. Pages poll with
`usePoll(fn, seconds)` (lib/poll.ts); the header "Refreshing / Paused"
indicator appears while a poll is registered and pauses all polls on click.
