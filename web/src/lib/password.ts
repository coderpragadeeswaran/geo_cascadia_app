/** geo-admin: the password rule for every new or reset password (the server checks the same: auth.password_problem).
 *  null = fine, else one plain sentence saying what is missing. */
export const PASSWORD_RULE = 'At least 10 characters, with an uppercase letter, a lowercase letter, a digit and a special character (such as ! # @ -), and not the user name.'

export function passwordProblem(pw: string, username = ''): string | null {
  const miss: string[] = []
  if (pw.length < 10) miss.push('at least 10 characters')
  if (!/[A-Z]/.test(pw)) miss.push('an uppercase letter')
  if (!/[a-z]/.test(pw)) miss.push('a lowercase letter')
  if (!/[0-9]/.test(pw)) miss.push('a digit')
  if (!/[^A-Za-z0-9\s]/.test(pw)) miss.push('a special character (such as ! # @ -)')
  const u = username.trim().toLowerCase()
  if (u && (pw.toLowerCase() === u || (u.length >= 4 && pw.toLowerCase().includes(u)))) return 'The password can’t be or contain the user name.'
  if (!miss.length) return null
  return 'The password needs ' + (miss.length > 1 ? `${miss.slice(0, -1).join(', ')} and ${miss[miss.length - 1]}` : miss[0]) + '.'
}
