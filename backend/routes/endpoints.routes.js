// Explicit catalog avoids exposing Express internals and documents access rules.
const entry = (method, path, description, access, scope) => ({ method, path, description, access, scope })
const common = [
  entry('GET', '/api/health', '檢查服務', 'public', 'common'),
  entry('GET', '/api/auth/me', '查看目前登入身份', 'authenticated', 'common'),
  entry('POST', '/api/logout', '清除登入 Cookie', 'public', 'common'),
  entry('GET', '/api/endpoints', '依身份列出 API', 'authenticated', 'common'),
]
const school = [
  entry('POST', '/api/login', '學校帳戶登入', 'public', 'school'),
  entry('GET', '/api/users', '查看本校用戶', 'school-admin', 'school'),
  entry('POST', '/api/import/users', '新增或更新本校用戶（JSON／Excel 批次匯入）', 'school-admin', 'school'),
  entry('PATCH', '/api/users/:userCode/password', '重設本校一般用戶密碼', 'school-admin', 'school'),
  entry('GET', '/api/roles', '查看本校角色', 'school', 'school'),
  entry('POST', '/api/import/roles', '單筆或批次新增及更新角色', 'school-admin', 'school'),
  entry('PATCH', '/api/update/roles', '修改自訂角色名稱', 'school-admin', 'school'),
  entry('DELETE', '/api/update/roles/:id', '刪除未被用戶使用的自訂角色', 'school-admin', 'school'),
  entry('GET', '/api/school/templates', '查看本校已開通 Template 及授權角色', 'school-admin', 'school'),
  entry('GET', '/api/templates', '查看目前角色可使用的 Template', 'school', 'school'),
  entry('GET', '/api/templates/:code', '查看指定 Template，須有使用權', 'school', 'school'),
  entry('PUT', '/api/roles/by-code/:roleCode/templates', '以角色代碼完整替換手動授權清單', 'school-admin', 'school'),
  entry('PUT', '/api/roles/:id/templates', '以角色 ID 完整替換手動授權清單', 'school-admin', 'school'),
  entry('PUT', '/api/roles/by-code/:roleCode/templates/:templateCode', '新增單項手動授權', 'school-admin', 'school'),
  entry('DELETE', '/api/roles/by-code/:roleCode/templates/:templateCode', '移除單項手動授權', 'school-admin', 'school'),
]
const activities = [
  entry('GET', '/api/activity/roles/:roleCode/permissions', 'View activity workflow role permissions', 'school-admin', 'school'),
  entry('PUT', '/api/activity/roles/:roleCode/permissions', 'Configure activity workflow role permissions', 'school-admin', 'school'),
  entry('GET', '/api/activities/by-code/:activityCode/participants', 'View accessible participants; requires tpl_activity', 'school', 'school'),
  entry('GET', '/api/activities/by-code/:activityCode/participants/:participantId', 'View participant and approval history', 'school', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants', 'Create roster entry; requires manage privilege', 'school', 'school'),
  entry('PATCH', '/api/activities/by-code/:activityCode/participants/:participantId', 'Save draft content as contributor or grade with grade privilege', 'school', 'school'),
  entry('DELETE', '/api/activities/by-code/:activityCode/participants/:participantId', 'Delete ungraded draft; requires manage privilege', 'school', 'school'),
  entry('PUT', '/api/activities/by-code/:activityCode/participants/:participantId/contributors', 'Assign content contributors; requires manage privilege', 'school', 'school'),
  entry('PUT', '/api/activities/by-code/:activityCode/participants/:participantId/approvers', 'Assign reviewers before grade submission; admin only', 'school-admin', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants/:participantId/submit-content', 'Submit and lock student content; contributor only', 'school', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants/:participantId/return-content', 'Return content for revision; requires grade privilege', 'school', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants/:participantId/submit-grade', 'Submit grade for approval or publish; requires submit privilege', 'school', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants/:participantId/withdraw-grade', 'Withdraw pending review; grade submitter only', 'school', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants/:participantId/approve', 'Approve current review round; assigned reviewer only', 'school', 'school'),
  entry('POST', '/api/activities/by-code/:activityCode/participants/:participantId/reject', 'Reject current review round; assigned reviewer only', 'school', 'school'),
  entry('GET', '/api/activities', '查看本校活動，須有 tpl_activity 使用權', 'school', 'school'),
  entry('GET', '/api/activities/:id', '查看本校指定活動，須有 tpl_activity 使用權', 'school', 'school'),
  entry('POST', '/api/import/activities', '新增本校活動，須已開通 tpl_activity', 'school-admin', 'school'),
  entry('PATCH', '/api/activities/:id', '修改本校活動，須已開通 tpl_activity', 'school-admin', 'school'),
  entry('DELETE', '/api/activities/:id', '刪除本校活動，須已開通 tpl_activity', 'school-admin', 'school'),
]
const developer = [
  entry('GET', '/api/developer/activities', '查看所有學校活動，可用 schoolCode 篩選', 'developer', 'developer'),
  entry('GET', '/api/developer/activities/:id', '跨校查看指定活動，不受學校 Template 授權限制', 'developer', 'developer'),
  entry('POST', '/api/developer/login', 'Developer 登入', 'public', 'developer'),
  entry('GET', '/api/developer/schools', '查看所有學校', 'developer', 'developer'),
  entry('POST', '/api/developer/import/schools', '單筆或批次新增及更新學校', 'developer', 'developer'),
  entry('PATCH', '/api/developer/schools/:schoolCode', '啟用或停用學校', 'developer', 'developer'),
  entry('GET', '/api/developer/templates', '查看全平台 Template', 'developer', 'developer'),
  entry('POST', '/api/developer/import/templates', '新增或更新全平台 Template', 'developer', 'developer'),
  entry('DELETE', '/api/developer/templates/:code', '刪除全平台 Template 及相關授權', 'developer', 'developer'),
  entry('GET', '/api/developer/school-templates', '查看所有學校 Template 授權', 'developer', 'developer'),
  entry('PUT', '/api/developer/schools/:schoolCode/templates/:code', '向指定學校開通 Template', 'developer', 'developer'),
  entry('DELETE', '/api/developer/schools/:schoolCode/templates/:code', '撤銷學校 Template 開通權', 'developer', 'developer'),
  ...school.filter(item => item.path !== '/api/login').map(item => ({ ...item,
    path: item.path.replace('/api/', '/api/developer/schools/:schoolCode/'),
    description: `指定學校：${item.description}`, access: 'developer', scope: 'developer-school',
  })),
]

export const registerEndpointRoutes = (app, { auth, appConfig }) => {
  app.get('/api/endpoints', auth.requireAuth, (request, response, next) => {
    const isDeveloper = request.auth.principalType === 'developer'
    const respond = () => {
      const isAdmin = ['admin', 'super_admin'].includes(request.user.role)
      const data = isDeveloper ? [...common, ...school, ...activities, ...developer]
        : [...common, ...[...school, ...activities].filter(item => isAdmin || item.access !== 'school-admin')]
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)
      if (isDeveloper && !appConfig.isProduction && local) {
        data.push(entry('GET', '/api/test/generate-token/:role', '本機測試 Token，僅限非 production', 'local-test', 'test'))
      }
      response.json({ success: true, data })
    }
    if (isDeveloper) return auth.requireDeveloper(request, response, respond)
    try { return respond() } catch (error) { next(error) }
  })
}
