const { SourceOfTruthParser } = require('./dist/sourceOfTruth');
const p = new SourceOfTruthParser('/home/shahid/projects/WebSocket-Mobile/backend_to_mobile_roadmap.md');
p.parse().then(r => {
  console.log('Categories:', r.categories.length);
  console.log('Priority tasks:', r.priorityMatrix.length);
  for (const pt of r.priorityMatrix) {
    console.log(' -', pt.priority, pt.category);
  }
}).catch(e => console.error(e));
