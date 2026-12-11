# hmpps-audit-schema

The Schema for HMPPS Audit events, in one place.

`schema/audit_event.avsc` is an Avro schema describing the event a service sends to HMPPS Audit.

Two repos use it:

- hmpps-audit-api receives events, stores them, and writes them to S3
- hmpps-audit-client/lib sends events, and generates its TypeScript types from this schema

Both include this repo as a git submodule pinned to a release tag, so each one stays exactly which version of the schema
it is on.

## The event

| Field           | Required | Validation Rule                    | Description                                            |
|-----------------|----------|------------------------------------|--------------------------------------------------------|
| `id`            | no       | UUID                               | Set by hmpps-audit-api when the event is stored        |
| `what`          | yes      | `SOME_EVENT`, up to 200 characters | What happened, e.g. `VIEW_PRISONER`                    |
| `when`          | yes      | ISO 8601 timestamp                 | When it happened, e.g. `2026-12-01T15:57:30Z`          |
| `operationId`   | no       | up to 80 characters                | The App Insights opeation id                           |
| `subjectId`     | no       | up to 200 characters               | Who or what the event is about, e.g. a prisoner number |
| `subjectType`   | no       | up to 200 characters               | The kind of subject, e.g. `PRISONER_ID`                |
| `correlationId` | no       | up to 80 characters                | Ties together the events from one request              |
| `who`           | no       | up to 80 characters                | The user who did it                                    |
| `service`       | no       | up to 200 characters               | The service that sent the event                        |
| `details`       | no       | JSON string                        | Anything else                                          |

The lengths are the column sizes in the hmpps-audit-api database, so a longer value fails when the API stores it.

Avro has no length rules, so the schema carries them as `maxLength` on each field.

Avro and Parquet ignore that key, and the tests check every example against it.

Some fields also have a `pattern`

- `what` is upper case letters and digits in words separated by single underscores, starting with a letter, e.g.
  `VIEW_PRISONER` or `PAGE_VIEW_PAGE_1`

`subjectType` has `allowedValues`, so it must be one of:

| Subject type     | Use when the subject is                                   |
|------------------|-----------------------------------------------------------|
| `PRISONER_ID`    | A prisoner. `subjectId` is the NOMIS prisoner number      |
| `CRN`            | A person on probation. `subjectId` is the NDelius CRN     |
| `SEARCH_TERM`    | Somthing the user searched for                            |
| `USER_ID`        | A staff member. `subjectId` is their username             |
| `NOT_APPLICABLE` | No personal details, or no subject                        |
| `NOMINAL_ID`     | A reference used by Intelligence Management Service (IMS) |
| `REPORT_ID`      | An operational or management information report           |

### Formats not enforced yet

Services have not sent these consistently, so the schema does not enforce them until the data has been improved with
each team:

- `operationId` is the App Insights operation id, usually 32 hexadecimal characters. Some services send a UUID.
- `correlationId` should be a UUID.

## Error messages

Each field has `errorMessages`, the full message to show when a rule is broken:

- `required`: a required field is missing
- `type`: the value is the wrong type, for example a number instead of a string
- `maxLength`: the value is too long
- `pattern`: the value is in the wrong format

## Running the tests

Needs Node 24 or later.

```bash
npm ci
npm run lint
npm run typecheck
npm test
```