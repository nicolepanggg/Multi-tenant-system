// Shared gate for business APIs. School entitlement remains mandatory for admins.
export const requireTemplateAccess = (db, templateCode) => async (request, response, next) => {
  try {
    const granted = await db.get(`SELECT st.school_code FROM school_templates st
      JOIN schools s ON s.school_code = st.school_code
      JOIN roles r ON r.school_code = st.school_code AND r.role_code = ?
      WHERE st.school_code = ? AND st.template_code = ? AND s.status = 1
      AND (r.role_code IN ('admin', 'super_admin') OR EXISTS (
        SELECT 1 FROM role_templates rt WHERE rt.school_code = r.school_code
        AND rt.role_code = r.role_code AND rt.template_code = st.template_code))`,
    request.user.role, request.user.schoolCode, templateCode)
    if (!granted) return response.status(403).json({ success: false, message: 'Template access is not granted' })
    next()
  } catch (error) { next(error) }
}
