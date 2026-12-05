import fs from 'node:fs';
import path from 'node:path';

function printHelp() {
  console.log(`Usage: node scripts/validate_configs.mjs [options]

Options:
  --configs <dir>   Directory containing configuration JSON files (default: ./configs)
  --schema <file>   JSON Schema file path (default: ./Schema.json)
  --out <file>      Output CSV report path (default: ./reports/config_validation_report.csv)
  --help            Print this help message and exit 0
`);
}

function parseArgs(args) {
  const options = {
    configs: './configs',
    schema: './Schema.json',
    out: './reports/config_validation_report.csv',
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg === '--configs' && i + 1 < args.length) {
      options.configs = args[++i];
    } else if (arg === '--schema' && i + 1 < args.length) {
      options.schema = args[++i];
    } else if (arg === '--out' && i + 1 < args.length) {
      options.out = args[++i];
    } else if (arg.startsWith('--')) {
      console.error(`Error: Unknown flag '${arg}'`);
      printHelp();
      process.exit(1);
    }
  }
  return options;
}

function stripBOM(content) {
  if (content.charCodeAt(0) === 0xFEFF) {
    return content.slice(1);
  }
  return content;
}

function getNestedValue(obj, path) {
  if (!path) return obj;
  const parts = path.split('.');
  let curr = obj;
  for (const part of parts) {
    if (curr == null || typeof curr !== 'object') return undefined;
    curr = curr[part];
  }
  return curr;
}

function csvEscape(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function collectJsonFiles(dir) {
  const results = [];
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        const rel = path.relative(dir, fullPath).replace(/\\/g, '/');
        results.push({ fullPath, rel });
      }
    }
  }
  walk(dir);
  results.sort((a, b) => a.rel.localeCompare(b.rel));
  return results;
}

function checkType(val, expectedType) {
  if (expectedType === 'null') {
    return val === null;
  }
  if (expectedType === 'array') {
    return Array.isArray(val);
  }
  if (expectedType === 'object') {
    return val !== null && typeof val === 'object' && !Array.isArray(val);
  }
  if (expectedType === 'integer') {
    return typeof val === 'number' && Number.isInteger(val);
  }
  if (expectedType === 'number') {
    return typeof val === 'number' && !Number.isNaN(val);
  }
  if (expectedType === 'string') {
    return typeof val === 'string';
  }
  if (expectedType === 'boolean') {
    return typeof val === 'boolean';
  }
  return false;
}

function validateSchema(value, schema, fieldPath, issues) {
  if (!schema || typeof schema !== 'object') return;

  // 1. type validation
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const matchesAny = types.some((t) => checkType(value, t));
    if (!matchesAny) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Expected type to be one of ${types.join(', ')}`,
        expected: types.join(', '),
        actual: value === null ? 'null' : (Array.isArray(value) ? 'array' : typeof value)
      });
      return; // If type is invalid, further validations might fail or not apply
    }
  }

  // 2. const validation
  if (schema.const !== undefined) {
    if (JSON.stringify(value) !== JSON.stringify(schema.const)) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Value must be constant ${JSON.stringify(schema.const)}`,
        expected: JSON.stringify(schema.const),
        actual: JSON.stringify(value)
      });
    }
  }

  // 3. enum validation
  if (Array.isArray(schema.enum)) {
    const found = schema.enum.some((item) => JSON.stringify(item) === JSON.stringify(value));
    if (!found) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Value must be one of enum values`,
        expected: JSON.stringify(schema.enum),
        actual: JSON.stringify(value)
      });
    }
  }

  // Number validations
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Value must be >= ${schema.minimum}`,
        expected: `>= ${schema.minimum}`,
        actual: value
      });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Value must be <= ${schema.maximum}`,
        expected: `<= ${schema.maximum}`,
        actual: value
      });
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Value must be > ${schema.exclusiveMinimum}`,
        expected: `> ${schema.exclusiveMinimum}`,
        actual: value
      });
    }
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Value must be < ${schema.exclusiveMaximum}`,
        expected: `< ${schema.exclusiveMaximum}`,
        actual: value
      });
    }
    if (schema.multipleOf !== undefined && schema.multipleOf > 0) {
      const quotient = value / schema.multipleOf;
      const remainder = Math.abs(quotient - Math.round(quotient));
      if (remainder > 1e-9) {
        issues.push({
          issue_type: 'invalid_value',
          field: fieldPath,
          message: `Value must be a multiple of ${schema.multipleOf}`,
          expected: `multiple of ${schema.multipleOf}`,
          actual: value
        });
      }
    }
  }

  // String validations
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `String length must be >= ${schema.minLength}`,
        expected: `minLength: ${schema.minLength}`,
        actual: value.length
      });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `String length must be <= ${schema.maxLength}`,
        expected: `maxLength: ${schema.maxLength}`,
        actual: value.length
      });
    }
    if (schema.pattern !== undefined) {
      try {
        const regex = new RegExp(schema.pattern);
        if (!regex.test(value)) {
          issues.push({
            issue_type: 'invalid_value',
            field: fieldPath,
            message: `String does not match pattern ${schema.pattern}`,
            expected: schema.pattern,
            actual: value
          });
        }
      } catch (err) {
        issues.push({
          issue_type: 'invalid_value',
          field: fieldPath,
          message: `Invalid regex pattern in schema: ${err.message}`,
          expected: schema.pattern,
          actual: value
        });
      }
    }
  }

  // Array validations
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Array length must be >= ${schema.minItems}`,
        expected: `minItems: ${schema.minItems}`,
        actual: value.length
      });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      issues.push({
        issue_type: 'invalid_value',
        field: fieldPath,
        message: `Array length must be <= ${schema.maxItems}`,
        expected: `maxItems: ${schema.maxItems}`,
        actual: value.length
      });
    }
    if (schema.uniqueItems === true) {
      const seen = new Set();
      for (const item of value) {
        const serialized = JSON.stringify(item);
        if (seen.has(serialized)) {
          issues.push({
            issue_type: 'invalid_value',
            field: fieldPath,
            message: `Array items must be unique`,
            expected: `uniqueItems: true`,
            actual: value.length
          });
          break;
        }
        seen.add(serialized);
      }
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => {
        const itemPath = fieldPath ? `${fieldPath}[${index}]` : `[${index}]`;
        validateSchema(item, schema.items, itemPath, issues);
      });
    }
  }

  // Object validations
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties || {};
    const required = Array.isArray(schema.required) ? schema.required : [];

    // Check required
    for (const reqProp of required) {
      if (!(reqProp in value)) {
        const reqPath = fieldPath ? `${fieldPath}.${reqProp}` : reqProp;
        issues.push({
          issue_type: 'missing_required',
          field: reqPath,
          message: `Missing required property '${reqProp}'`,
          expected: 'present',
          actual: 'missing'
        });
      }
    }

    // Check properties
    for (const [propName, propVal] of Object.entries(value)) {
      const propPath = fieldPath ? `${fieldPath}.${propName}` : propName;
      if (props[propName] !== undefined) {
        validateSchema(propVal, props[propName], propPath, issues);
      } else {
        // additionalProperties
        if (schema.additionalProperties === false) {
          issues.push({
            issue_type: 'invalid_value',
            field: propPath,
            message: `Additional property '${propName}' not allowed`,
            expected: 'allowed properties only',
            actual: propName
          });
        } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
          validateSchema(propVal, schema.additionalProperties, propPath, issues);
        }
      }
    }
  }
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  // 1. Validate Schema
  let schemaRaw;
  try {
    if (!fs.existsSync(options.schema)) {
      console.error(`Error: Schema file not found: ${options.schema}`);
      process.exit(1);
    }
    const stat = fs.statSync(options.schema);
    if (!stat.isFile()) {
      console.error(`Error: Schema path is not a file: ${options.schema}`);
      process.exit(1);
    }
    schemaRaw = fs.readFileSync(options.schema, 'utf8');
  } catch (err) {
    console.error(`Error: Failed to read schema file '${options.schema}': ${err.message}`);
    process.exit(1);
  }

  let schema;
  try {
    schema = JSON.parse(stripBOM(schemaRaw));
  } catch (err) {
    console.error(`Error: Failed to parse schema JSON from '${options.schema}': ${err.message}`);
    process.exit(1);
  }

  // 2. Validate configs directory
  try {
    if (!fs.existsSync(options.configs)) {
      console.error(`Error: Configs directory not found: ${options.configs}`);
      process.exit(1);
    }
    const stat = fs.statSync(options.configs);
    if (!stat.isDirectory()) {
      console.error(`Error: Configs path is not a directory: ${options.configs}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(`Error: Failed to access configs directory '${options.configs}': ${err.message}`);
    process.exit(1);
  }

  const jsonFiles = collectJsonFiles(options.configs);
  let filesScanned = 0;
  let validFiles = 0;
  let filesWithIssues = 0;
  let unreadableCount = 0;
  let invalidJsonCount = 0;
  const issueCountsByType = {
    missing_required: 0,
    invalid_value: 0,
    unreadable_file: 0,
    invalid_json: 0,
  };

  const allIssues = [];

  for (const fileObj of jsonFiles) {
    filesScanned++;
    let contentRaw;
    try {
      const stat = fs.statSync(fileObj.fullPath);
      if (!stat.isFile()) {
        throw new Error('Not a regular file');
      }
      contentRaw = fs.readFileSync(fileObj.fullPath, 'utf8');
    } catch (err) {
      unreadableCount++;
      issueCountsByType.unreadable_file++;
      filesWithIssues++;
      allIssues.push({
        file: fileObj.rel,
        issue_type: 'unreadable_file',
        field: '',
        message: `Unreadable file: ${err.message}`,
        expected: 'readable file',
        actual: err.code || 'error'
      });
      continue;
    }

    let parsed;
    try {
      parsed = JSON.parse(stripBOM(contentRaw));
    } catch (err) {
      invalidJsonCount++;
      issueCountsByType.invalid_json++;
      filesWithIssues++;
      allIssues.push({
        file: fileObj.rel,
        issue_type: 'invalid_json',
        field: '',
        message: `Invalid JSON: ${err.message}`,
        expected: 'valid json',
        actual: 'syntax error'
      });
      continue;
    }

    const fileIssues = [];
    validateSchema(parsed, schema, '', fileIssues);

    if (fileIssues.length > 0) {
      filesWithIssues++;
      for (const iss of fileIssues) {
        issueCountsByType[iss.issue_type] = (issueCountsByType[iss.issue_type] || 0) + 1;
        allIssues.push({
          file: fileObj.rel,
          ...iss
        });
      }
    } else {
      validFiles++;
    }
  }

  // 3. Write CSV report
  try {
    const outDir = path.dirname(options.out);
    if (outDir && outDir !== '.') {
      fs.mkdirSync(outDir, { recursive: true });
    }
    const csvRows = ['file,issue_type,field,message,expected,actual'];
    for (const iss of allIssues) {
      csvRows.push([
        csvEscape(iss.file),
        csvEscape(iss.issue_type),
        csvEscape(iss.field),
        csvEscape(iss.message),
        csvEscape(iss.expected),
        csvEscape(iss.actual),
      ].join(','));
    }
    fs.writeFileSync(options.out, csvRows.join('\n') + '\n', 'utf8');
  } catch (err) {
    console.error(`Error: Failed to write CSV report to '${options.out}': ${err.message}`);
    process.exit(1);
  }

  // 4. Print structured summary to stdout
  console.log('=== Configuration Validation Summary ===');
  console.log(`Files scanned: ${filesScanned}`);
  console.log(`Valid files: ${validFiles}`);
  console.log(`Files with issues: ${filesWithIssues}`);
  console.log(`Unreadable files: ${unreadableCount}`);
  console.log(`Invalid JSON files: ${invalidJsonCount}`);
  console.log('Issue counts by type:');
  for (const [type, count] of Object.entries(issueCountsByType)) {
    console.log(`  - ${type}: ${count}`);
  }
  console.log(`CSV report written to: ${options.out}`);

  const totalIssuesCount = allIssues.length;
  if (totalIssuesCount === 0) {
    process.exit(0);
  } else {
    process.exit(2);
  }
}

main();
