/** Keeps the assignment heading and body in one editable notebook text flow. */
export function assignmentNotebookText(title: string, content: string) {
  return title ? `${title}\n\n${content}` : content || '\n\n'
}

/** Assignment sheets print the title in their Topic field and reserve the writing body for content. */
export function assignmentRenderText(title: string, content: string, paperType?: string) {
  return paperType === 'assignment-sheet' ? content : assignmentNotebookText(title, content)
}

/** Parses the heading/body divider while retaining normal newlines in the body. */
export function splitAssignmentNotebookText(value: string) {
  const text = value.replace(/\r\n?/g, '\n')
  const divider = text.indexOf('\n\n')
  if (divider >= 0) return { title: text.slice(0, divider).slice(0, 100), content: text.slice(divider + 2) }
  return { title: '', content: text }
}
