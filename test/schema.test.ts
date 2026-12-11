import {readFileSync, readdirSync} from "node:fs";
import {join} from 'node:path'
import avro from 'avsc'

type ErrorMessages = { required?: string; type?: string; maxLength?: string; pattern?: string, allowedValues?: string }
type Field = {
    name: string
    type: unknown
    default?: unknown
    maxLength?: number
    pattern?: string
    allowedValues?: string[]
    doc?: string
    errorMessages?: ErrorMessages
}

type Schema = { fields: Field[] }
type Event = Record<string, unknown>

const root = join(__dirname, '..')
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf-8'))

const schema: Schema = readJson('schema/audit_event.avsc')
const type = avro.Type.forSchema(schema as avro.Schema)

const REQUIRED_FIELDS = ['what', 'when']

const examples = (dir: string) =>
    readdirSync(join(root, dir))
        .filter(file => file.endsWith('.json'))
        .map(file => [file, readJson(join(dir, file))])

/**
 * The column sizes in hmpps-audit-api (db/audit_postgresql)
 */
const API_COLUMN_LENGTHS: Record<string, number> = {
    what: 200,
    operationId: 80,
    subjectId: 200,
    subjectType: 200,
    correlationId: 80,
    who: 80,
    service: 200
}

const fieldNamed = (name: string) => schema.fields.find(field => field.name === name)
type FieldError = { field: string; message: string | undefined }

const validate = (event: Event): FieldError[] => {
    const errors: FieldError[] = []

    type.isValid(event, {
        errorHook: path => {
            const field = path.join('.')
            const messages = fieldNamed(field)?.errorMessages
            errors.push({field, message: event[field] === undefined ? messages?.required : messages?.type})
        }
    })

    schema.fields.forEach(field => {
        const value = event[field.name]
        if (typeof value !== 'string') return false
        if (field.maxLength !== undefined && value.length > field.maxLength) {
            errors.push({field: field.name, message: field.errorMessages?.maxLength})
        }
        if (field.pattern !== undefined && !new RegExp(field.pattern).test(value)) {
            errors.push({field: field.name, message: field.errorMessages?.pattern})
        }
        if (field.allowedValues !== undefined && !field.allowedValues.includes(value)) {
            errors.push({field: field.name, message: field.errorMessages?.allowedValues})
        }
    })

    return errors;
}

const error = (field: string, rule: keyof ErrorMessages): FieldError => ({
    field,
    message: fieldNamed(field)?.errorMessages?.[rule],
})

const WHEN = '2021-04-01T15:15:30Z'
const UUID = 'fdde2470-6a23-461e-9e09-6d70d1f04694'
const withField = (field: string, value: unknown): Event => ({what: 'VIEW_PRISONER', when: WHEN, [field]: value})

const OPTIONAL_FIELDS = schema.fields.map(field => field.name).filter(name => !REQUIRED_FIELDS.includes(name))

const EXPECTED_ERRORS: Record<string, FieldError[]> = {
    'invalid-missing-what.json': [error('what', 'required')],
    'invalid-what-type.json': [error('what', 'type')],
    'invalid-subject-type-not-allowed.json': [error('subjectType', 'allowedValues')],
    'invalid-what-not-upper-snake-case.json': [error('what', 'pattern')],
    'invalid-what-too-long.json': [error('what', 'maxLength')],
    'invalid-who-too-long.json': [error('who', 'maxLength')],
}

describe('audit_event.avsc', () => {
    it('has unique field names ', () => {
        const names = schema.fields.map((field: { name: any; }) => field.name)
        expect(names).toEqual([...new Set(names)])
    });

    it.each(REQUIRED_FIELDS)('keeps %s as a required string', name => {
        expect(schema.fields.find(field => field.name === name)?.type).toBe('string')
    })

    it('has an error message for every rule', () => {
        const missing = schema.fields.flatMap(field => {
            const messages = field.errorMessages ?? {}
            return [
                !messages.type && `${field.name}.type`,
                REQUIRED_FIELDS.includes(field.name) && !messages.required && `${field.name}.required`,
                field.maxLength !== undefined && !messages.maxLength && `${field.name}.maxLength`,
                field.pattern !== undefined && !messages.pattern && `${field.name}.pattern`,
            ].filter(Boolean)
        })
        expect(missing).toEqual([])
    });

    it('gives the same number in each length message as in maxLength', () => {
        const wrong = schema.fields
            .filter(field => field.maxLength !== undefined)
            .filter(field => !field.errorMessages?.maxLength?.includes(`${field.maxLength} characters`))
            .map(field => field.name)
        expect(wrong).toEqual([])
    });

    it('matches the hmpps-audit-api column lengths ', () => {
        const lengths = Object.fromEntries(
            schema.fields.filter(field => field.maxLength !== undefined).map(field => [field.name, field.maxLength])
        )
        expect(lengths).toEqual(API_COLUMN_LENGTHS)
    });
})

describe('required fields', () => {
    it.each(REQUIRED_FIELDS)('rejects an event without %s', field => {
        const event = {what: 'VIEW_PRISONER', when: WHEN}
        delete (event as Event)[field]
        expect(validate(event)).toEqual([error(field, 'required')])
    })

    it.each(REQUIRED_FIELDS)('rejects null as %s', field => {
        expect(validate(withField(field, null))).toEqual([error(field, 'type')])
    })

    it('accepts an event with only what and when ', () => {
        expect(validate({what: 'VIEW_PRISONER', when: WHEN})).toEqual([])
    });
})

describe('types', () => {
    it.each(schema.fields.map(field => field.name))('rejects a number as %s', field => {
        expect(validate(withField(field, 123))).toEqual([error(field, 'type')])
    })

    it.each(OPTIONAL_FIELDS)('accepts null as %s', field => {
        expect(validate(withField(field, null))).toEqual([])
    })
})

describe('what', () => {

    it('accepts 200 characters and rejects 201 ', () => {
        expect(validate(withField('what', 'A'.repeat(200)))).toEqual([])
        expect(validate(withField('what', 'A'.repeat(201)))).toEqual([error('what', 'maxLength')])
    });

    it.each(['VIEW_PRISONERS', 'PAGE_VIEW_PAGE_1', 'LOGIN', 'A'])('accepts %s', what => {
        expect(validate(withField('what', what))).toEqual([])
    });

    it.each(['', 'view_prisoners', 'View_Prisoners', 'VIEW__PRISONERS', 'VIEW__PRISONERS_', '_VIEW', '1_event', "VIEW PRISONER"])
    ('rejects %s', what => {
        expect(validate(withField('what', what))).toEqual([error('what', 'pattern')])
    });
})

const SUBJECT_TYPES = ['PRISONER_ID', 'CRN', 'SEARCH_TERM', 'USER_ID', 'NOT_APPLICABLE', 'NOMINAL_ID', 'REPORT_ID']

describe('subjectType', () => {
    it('allows exactly the documented subject types ', () => {
        expect(fieldNamed('subjectType')?.allowedValues).toEqual(SUBJECT_TYPES)
    });

    it.each(SUBJECT_TYPES)('accepts %s', subjectType => {
        expect(validate(withField('subjectType', subjectType))).toEqual([])
    })

    it.each([
        '',
        'PRISONER',
        'prisoner_id',
        ' PRISONER_ID',
        '_PRISONER_ID',
        'PRISONER_ID_',
        'NOT APPLICABLE',
        'NOMIS_ID'
    ])('rejects %s', subjectType => {
        expect(validate(withField('subjectType', subjectType))).toEqual([error('subjectType', 'allowedValues')])
    })
})

describe('examples', () => {
    it.each(examples('examples'))('accepts %s', (_file, event) => {
        expect(validate(event)).toEqual([])
    })

    it.each(examples('examples/invalid'))('gives the expected error for %s', (file, event) => {
        expect(validate(event)).toEqual(EXPECTED_ERRORS[file])
    })
})