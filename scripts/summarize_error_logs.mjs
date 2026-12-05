import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

function printHelp() {
  console.log(`Usage: node scripts/summarize_error_logs.mjs [options]

Options:
  --logs <dir>   Directory containing log files (default: ./logs)
  --out <file>   Output CSV summary path (default: ./reports/error_logs_summary.csv)
  --top <n>      Number of top error groups to display in stdout summary (default: 10)
  --help         Print this help message and exit 0
`);
}

function parseArgs(args) {
  const options = {
    logs: './logs',
    out: './reports/error_logs_summary.csv',
    top: 10,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg === '--logs' && i + 1 < args.length) {
      options.logs = args[++i];
    } else if (arg === '--out' && i + 1 < args.length) {
      options.out = args[++i];
    } else if (arg === '--top' && i + 1 < args.length) {
      const parsed = Number.parseInt(args[++i], 10);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        options.top = parsed;
      }
    } else if (arg.startsWith('--')) {
      console.error(`Error: Unknown flag '${arg}'`);
      printHelp();
      process.exit(1);
    }
  }
  return options;
}

function csvEscape(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeExample(text) {
  if (!text) return '';
  const flat = text.replace(/[\r\n]+/g, ' ').trim();
  if (flat.length <= 220) return flat;
  return flat.slice(0, 217) + '...';
}

function collectLogFiles(dir) {
  const results = [];
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const rel = path.relative(dir, fullPath).replace(/\\/g, '/');
        results.push({ fullPath, rel });
      }
    }
  }
  walk(dir);
  results.sort((a, b) => a.rel.localeCompare(b.rel));
  return results;
}

function extractFromJson(obj, fileStem) {
  const level = String(obj.level || obj.severity || '').toLowerCase();
  const status = Number(obj.status || obj.statusCode || 0);

  const isErrorLevel = /error|fatal|critical|err/.test(level) && level !== 'info';
  const hasErrorObj = obj.error !== undefined && obj.error !== null && obj.error !== '' || obj.err !== undefined && obj.err !== null && obj.err !== '';
  const hasErrCode = (obj.code !== undefined && obj.code !== null && obj.code !== '') || (obj.type !== undefined && obj.type !== null && obj.type !== '');
  
  let isError = false;
  if (status >= 500) {
    isError = true;
  } else if (isErrorLevel) {
    isError = true;
  } else if (hasErrorObj) {
    isError = true;
  } else if (hasErrCode && level !== 'info') {
    isError = true;
  }

  if (!isError) return null;

  const service = obj.service || obj.serviceName || obj.app || obj.component || obj.logger || obj.source || fileStem;

  let errorType = '';
  if (obj.error_type) errorType = String(obj.error_type);
  else if (obj.errorType) errorType = String(obj.errorType);
  else if (obj.error && typeof obj.error === 'object') {
    errorType = String(obj.error.name || obj.error.code || '');
  } else if (obj.error && typeof obj.error === 'string') {
    errorType = obj.error;
  } else if (obj.err && typeof obj.err === 'object') {
    errorType = String(obj.err.name || obj.err.code || '');
  } else if (obj.err && typeof obj.err === 'string') {
    errorType = obj.err;
  }
  if (!errorType && obj.type) errorType = String(obj.type);
  if (!errorType && obj.code) errorType = String(obj.code);
  if (!errorType) {
    if (status >= 500) {
      errorType = 'HTTP_' + status;
    } else {
      errorType = 'UnknownError';
    }
  }

  return { service: String(service), errorType: String(errorType) };
}

function extractFromPlain(line, fileStem) {
  const upper = line.toUpperCase();
  const hasErrorKeyword = upper.includes('ERROR') || upper.includes('FATAL') || upper.includes('CRITICAL') || line.includes('[err]') || line.includes('Exception') || line.includes('Error:') || /HTTP\s*5\d\d/i.test(line) || /STATUS\s*[:=]\s*5\d\d/i.test(line);

  if (!hasErrorKeyword) return null;

  let service = '';
  const serviceMatch = line.match(/\bservice=([^\s,]+)/i);
  if (serviceMatch) {
    service = serviceMatch[1];
  } else {
    const brackets = line.match(/\[([^\]]+)\]/g);
    if (brackets) {
      for (const b of brackets) {
        const inner = b.slice(1, -1).trim();
        const lowerInner = inner.toLowerCase();
        if (
          !['info', 'warn', 'warning', 'error', 'fatal', 'critical', 'debug', 'trace', 'err'].includes(lowerInner) &&
          !/^\d{4}-\d{2}-\d{2}/.test(inner) &&
          !/^\d{2}:\d{2}:\d{2}/.test(inner) &&
          !/^\d+$/.test(inner)
        ) {
          service = inner;
          break;
        }
      }
    }
  }
  if (!service) {
    service = fileStem;
  }

  let errorType = '';
  const typeMatch = line.match(/\b(?:type|error_type|errorType)=([^\s,]+)/i);
  if (typeMatch) {
    errorType = typeMatch[1];
  } else {
    const codeMatch = line.match(/\bcode=([^\s,]+)/i);
    if (codeMatch) {
      errorType = codeMatch[1];
    }
  }

  if (!errorType) {
    const errnoMatch = line.match(/\b(ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EACCES|ENOENT|EPIPE|ERR_[A-Z0-9_]+)\b/);
    if (errnoMatch) {
      errorType = errnoMatch[1];
    }
  }

  if (!errorType) {
    const excMatch = line.match(/\b([A-Z][a-zA-Z0-9_]*(?:Error|Exception))\b/);
    if (excMatch) {
      errorType = excMatch[1];
    }
  }

  if (!errorType) {
    const http5xx = line.match(/HTTP\s*(5\d\d)/i) || line.match(/status\s*[:=]\s*(5\d\d)/i);
    if (http5xx) {
      errorType = 'HTTP_' + http5xx[1];
    }
  }

  if (!errorType) {
    errorType = 'GenericError';
  }

  return { service: String(service), errorType: String(errorType) };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  const logsDir = path.resolve(options.logs);
  if (!fs.existsSync(logsDir) || !fs.statSync(logsDir).isDirectory()) {
    console.error(`Error: Logs directory '${options.logs}' does not exist or is not a directory.`);
    process.exit(1);
  }

  const files = collectLogFiles(logsDir);
  let filesScanned = 0;
  let unreadableFiles = 0;
  const unreadableList = [];
  let totalLinesScanned = 0;
  let totalErrorEvents = 0;

  const groupsMap = new Map();

  for (const fileObj of files) {
    filesScanned++;
    const fileStem = path.basename(fileObj.rel, path.extname(fileObj.rel));
    let fileStream;
    try {
      fileStream = fs.createReadStream(fileObj.fullPath, { encoding: 'utf8' });
    } catch (err) {
      unreadableFiles++;
      unreadableList.push(fileObj.rel);
      continue;
    }

    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    });

    let fileError = false;
    await new Promise((resolve) => {
      rl.on('line', (line) => {
        totalLinesScanned++;
        const trimmed = line.trim();
        if (!trimmed) return;

        let res = null;
        if (trimmed.startsWith('{')) {
          try {
            const parsed = JSON.parse(trimmed);
            res = extractFromJson(parsed, fileStem);
          } catch (e) {
            res = extractFromPlain(trimmed, fileStem);
          }
        } else {
          res = extractFromPlain(trimmed, fileStem);
        }

        if (res) {
          totalErrorEvents++;
          const key = `${res.service}\0${res.errorType}`;
          const sanitized = sanitizeExample(line);
          if (groupsMap.has(key)) {
            const group = groupsMap.get(key);
            group.count++;
          } else {
            groupsMap.set(key, {
              service: res.service,
              errorType: res.errorType,
              count: 1,
              firstSampleFile: fileObj.rel,
              example: sanitized,
            });
          }
        }
      });

      fileStream.on('error', () => {
        if (!fileError) {
          fileError = true;
          unreadableFiles++;
          unreadableList.push(fileObj.rel);
        }
        resolve();
      });

      rl.on('close', () => {
        resolve();
      });
    });
  }

  const groups = Array.from(groupsMap.values());
  groups.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    const sComp = a.service.localeCompare(b.service);
    if (sComp !== 0) {
      return sComp;
    }
    return a.errorType.localeCompare(b.errorType);
  });

  const outPath = path.resolve(options.out);
  const outDir = path.dirname(outPath);
  fs.mkdirSync(outDir, { recursive: true });

  const csvRows = ['rank,service,error_type,count,sample_file,example'];
  groups.forEach((g, idx) => {
    const rank = idx + 1;
    const row = [
      rank,
      csvEscape(g.service),
      csvEscape(g.errorType),
      g.count,
      csvEscape(g.firstSampleFile),
      csvEscape(g.example),
    ].join(',');
    csvRows.push(row);
  });

  fs.writeFileSync(outPath, csvRows.join('\n') + '\n', 'utf8');

  console.log(`=== Error Logs Summary Report ===`);
  console.log(`Files scanned: ${filesScanned}`);
  if (unreadableFiles > 0) {
    console.log(`Unreadable files: ${unreadableFiles} (${unreadableList.join(', ')})`);
  } else {
    console.log(`Unreadable files: 0`);
  }
  console.log(`Total lines scanned: ${totalLinesScanned}`);
  console.log(`Total error events: ${totalErrorEvents}`);
  console.log(`Distinct error groups: ${groups.length}`);
  console.log(`CSV output path: ${options.out}`);
  console.log(`\nTop ${Math.min(options.top, groups.length)} most frequent error groups:`);
  
  const topN = groups.slice(0, options.top);
  if (topN.length === 0) {
    console.log(`  (No error events found)`);
  } else {
    topN.forEach((g, idx) => {
      console.log(`  ${idx + 1}. [service: ${g.service}] [type: ${g.errorType}] - Count: ${g.count}`);
      console.log(`     Sample file: ${g.firstSampleFile}`);
      console.log(`     Example: ${g.example}`);
    });
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
