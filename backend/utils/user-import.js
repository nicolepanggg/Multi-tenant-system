import ExcelJS from 'exceljs'
import multer from 'multer'

export const userUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
}).single('file')

export const readUserImport = async request => {
  let input = request.body
  let rows
  if (request.file) {
    const name = request.file.originalname.toLowerCase()
    if (name.endsWith('.json')) {
      try { input = JSON.parse(request.file.buffer.toString('utf8')) }
      catch { throw new TypeError('Invalid JSON file') }
      if (!Array.isArray(input)) throw new TypeError('JSON file must contain an array of users')
    } else if (name.endsWith('.xlsx')) {
      const workbook = new ExcelJS.Workbook()
      try { await workbook.xlsx.load(request.file.buffer) }
      catch { throw new TypeError('Invalid Excel .xlsx file') }
      const sheet = workbook.worksheets[0]
      if (!sheet) throw new TypeError('Excel file must contain a worksheet')
      const headers = []
      const allowed = new Set(['userCode', 'userId', 'chiName', 'engName', 'role', 'password', 'isActive'])
      sheet.getRow(1).eachCell((cell, column) => {
        const header = cell.text.trim()
        if (!allowed.has(header) || headers.includes(header)) throw new TypeError(`Invalid or duplicate Excel header: ${header}`)
        headers[column] = header
      })
      for (const field of ['chiName', 'role', 'password']) {
        if (!headers.includes(field)) throw new TypeError(`Missing Excel header: ${field}`)
      }
      if (!headers.includes('userCode') && !headers.includes('userId')) throw new TypeError('Missing Excel header: userCode')
      rows = []
      sheet.eachRow((row, number) => {
        if (number === 1) return
        const item = {}
        headers.forEach((header, column) => {
          const cell = row.getCell(column)
          if (cell.value == null || cell.text.trim() === '') return
          const value = cell.text
          item[header] = header === 'isActive'
            ? (/^(true|1)$/i.test(value.trim()) ? true : /^(false|0)$/i.test(value.trim()) ? false : value)
            : value
        })
        rows.push({ input: item, row: number })
      })
    } else throw new TypeError('Upload a .xlsx or .json file')
  } else if (request.is('multipart/form-data')) throw new TypeError('Provide a file in the file field')
  const batch = !!request.file || Array.isArray(input)
  rows ??= (Array.isArray(input) ? input : [input]).map((item, index) => ({ input: item, row: index + 1 }))
  if (!rows.length || rows.length > 200) throw new TypeError('Provide 1 to 200 users')
  return { batch, rows }
}
