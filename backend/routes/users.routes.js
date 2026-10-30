export const registerUsersRoutes = (app, { db, auth }) => {
  app.get('/api/users', auth.requireAuth, auth.requireAdmin, async (request, response, next) => {
    try {
      const users = await db.all(
        'SELECT id AS userId, school_code AS schoolCode, user_code AS userCode, chi_name AS chiName, eng_name AS engName, role_code AS role, is_active AS isActive, create_at AS createdAt FROM users WHERE school_code = ? ORDER BY id',
        request.user.schoolCode,
      )
      response.json({ success: true, data: users })
    } catch (error) {
      next(error)
    }
  })

}


