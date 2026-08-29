const fs = require('fs');
const path = require('path');

const specsDir = path.join(__dirname, 'node_modules', 'react-native-gesture-handler', 'src', 'specs');

const files = fs.readdirSync(specsDir).filter(f => f.endsWith('.ts'));

for (const file of files) {
  const filePath = path.join(specsDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  
  // Replace all CodegenTypes.XYZ with XYZ
  content = content.replace(/CodegenTypes\.([a-zA-Z0-9_]+)/g, '$1');
  
  // Update the import
  // Replace: import type { CodegenTypes, TurboModule } from 'react-native';
  // With: import type { Double, Int32, Float, WithDefault, DirectEventHandler, TurboModule } from 'react-native';
  if (content.includes('import type { CodegenTypes,')) {
    content = content.replace('import type { CodegenTypes,', 'import type { Double, Int32, Float, WithDefault, DirectEventHandler,');
  } else if (content.includes('import type { CodegenTypes }')) {
    content = content.replace('import type { CodegenTypes }', 'import type { Double, Int32, Float, WithDefault, DirectEventHandler }');
  } else if (content.includes('  CodegenTypes,')) {
    content = content.replace('  CodegenTypes,', '  Double, Int32, Float, WithDefault, DirectEventHandler,');
  }
  
  fs.writeFileSync(filePath, content, 'utf8');
}

console.log('Patched RNGH specs!');
