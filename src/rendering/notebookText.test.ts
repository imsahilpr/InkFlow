import assert from 'node:assert/strict'
import test from 'node:test'
import { assignmentNotebookText, splitAssignmentNotebookText } from './notebookText.ts'

test('notebook editing preserves the title/body divider and body paragraphs', () => {
  const editable = assignmentNotebookText('Water cycle', 'First paragraph\n\nSecond paragraph')
  assert.deepEqual(splitAssignmentNotebookText(editable), { title: 'Water cycle', content: 'First paragraph\n\nSecond paragraph' })
})

test('notebook editing handles body line breaks and Windows line endings', () => {
  assert.deepEqual(splitAssignmentNotebookText('Body line one\r\nBody line two'), { title: '', content: 'Body line one\nBody line two' })
  assert.deepEqual(splitAssignmentNotebookText(''), { title: '', content: '' })
})

test('notebook heading remains bounded to the assignment title limit', () => {
  assert.equal(splitAssignmentNotebookText(`${'x'.repeat(110)}\n\nbody`).title.length, 100)
})
