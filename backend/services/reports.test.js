import assert from 'node:assert/strict'
import test from 'node:test'
import { reportValues } from './reports.js'

const foundReport = {
  pet_name: '  Milo  ',
  pet_type: 'Dog',
  breed: '  Terrier  ',
  gender: 'Unknown',
  color: ' Brown ',
  physical_description: ' White chest ',
  location_found: ' Main street ',
  latitude: '',
  longitude: '',
  date_found: '2026-12-01',
  additional_notes: ' Blue collar ',
}

test('found report insert values align with found_pets columns', () => {
  assert.deepEqual(reportValues(foundReport, 'found', 27, 'pet.jpg'), [
    27, 'Milo', 'Dog', 'Terrier', 'Unknown', 'Brown', 'White chest', 'Main street',
    null, null, '2026-12-01', 'Blue collar', 'pet.jpg',
  ])
})

test('found report update values omit the owner column but preserve name and notes', () => {
  assert.deepEqual(reportValues(foundReport, 'found', 27, null, false), [
    'Milo', 'Dog', 'Terrier', 'Unknown', 'Brown', 'White chest', 'Main street',
    null, null, '2026-12-01', 'Blue collar', null,
  ])
})
