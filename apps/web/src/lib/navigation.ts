export interface BreadcrumbSegment {
  label: string;
  href?: string;
}

export function getBreadcrumbSegments(pathname: string): BreadcrumbSegment[] {
  if (pathname === '/') {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '欢迎使用' }];
  }
  if (pathname.startsWith('/chat/')) {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '对话问数' }];
  }
  if (pathname === '/agents') {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '智能体' }];
  }
  if (pathname.startsWith('/agents/')) {
    return [{ label: '智能体', href: '/agents' }, { label: '详情与配置' }];
  }
  if (pathname === '/dashboard') {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '数据看板与 Saved Tables' }];
  }
  if (pathname === '/canvas') {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '分析画卷' }];
  }
  if (pathname === '/skills') {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '技能' }];
  }
  if (pathname === '/automations') {
    return [{ label: 'CRM 增长分析', href: '/' }, { label: '自动化' }];
  }
  if (pathname === '/settings/project') {
    return [{ label: '系统设置', href: '/settings/project' }, { label: '项目设置' }];
  }
  if (pathname === '/settings/datasources') {
    return [{ label: '项目治理', href: '/settings/metrics' }, { label: '数据源' }];
  }
  if (pathname === '/settings/datasources/new') {
    return [{ label: '数据源', href: '/settings/datasources' }, { label: '添加数据源' }];
  }
  if (pathname.startsWith('/settings/datasources/')) {
    return [{ label: '数据源', href: '/settings/datasources' }, { label: '表与字段语义配置' }];
  }
  if (pathname === '/settings/collections') {
    return [{ label: '项目治理', href: '/settings/metrics' }, { label: '采集表' }];
  }
  if (pathname === '/settings/connections') {
    return [{ label: '项目治理', href: '/settings/metrics' }, { label: '数据接入 (SQL Server / MySQL)' }];
  }
  if (pathname === '/settings/metrics') {
    return [{ label: '项目治理', href: '/settings/metrics' }, { label: '指标库与逐个开放' }];
  }
  if (pathname.startsWith('/settings/metrics/')) {
    return [{ label: '指标库', href: '/settings/metrics' }, { label: 'SQL 验证与审计' }];
  }
  if (pathname === '/settings/models') {
    return [{ label: '系统设置', href: '/settings/metrics' }, { label: '模型组管理' }];
  }
  if (pathname === '/settings/members') {
    return [{ label: '成员与权限', href: '/settings/roles' }, { label: '项目成员' }];
  }
  if (pathname === '/settings/roles') {
    return [{ label: '数据访问控制', href: '/settings/policies' }, { label: '角色与数据范围预览' }];
  }
  if (pathname === '/settings/policies') {
    return [{ label: '数据访问控制', href: '/settings/policies' }, { label: '策略' }];
  }
  if (pathname.startsWith('/settings/policies/')) {
    return [{ label: '策略', href: '/settings/policies' }, { label: '行级变量与脱敏规则' }];
  }
  if (pathname.startsWith('/share/')) {
    return [{ label: 'AskData CRM', href: '/' }, { label: '公开只读分享' }];
  }
  return [{ label: 'AskData CRM', href: '/' }];
}
