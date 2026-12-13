/* A fictional 36-month project, used on first visit and by "Load example". */
(function (CG) {
  'use strict';

  CG.exampleProject = function () {
    const partners = [
      ['UNI', 'Example University', 'EL'], ['RTO', 'Example Research Institute', 'DE'],
      ['SME', 'Example Tech SME', 'IT'], ['CITY', 'Example Municipality', 'ES'], ['NGO', 'Example Association', 'BE']
    ].map(([short, name, country]) => ({ uid: 'p-' + short.toLowerCase(), short, name, country }));
    const p = s => 'p-' + s.toLowerCase();

    const task = (title, months, lead, others = []) => ({ uid: CG.uid(), title, months, lead: p(lead), partners: others.map(p) });
    const dlv = (title, month, lead, type = 'R', level = 'PU') => ({ uid: CG.uid(), title, month: String(month), lead: p(lead), type, level });
    const wp = (uid, title, lead, effort, tasks, deliverables) => ({
      uid, title, lead: p(lead), months: '', color: '',
      effort: Object.fromEntries(Object.entries(effort).map(([k, v]) => [p(k), v])), tasks, deliverables
    });

    const wps = [
      wp('w1', 'Project management and coordination', 'UNI', { UNI: 18, RTO: 2, SME: 2, CITY: 1, NGO: 1 }, [
        task('Administrative and financial management', '1-36', 'UNI'),
        task('Quality, risk and data management', '1-36', 'UNI', ['RTO'])
      ], [dlv('Project handbook', 3, 'UNI', 'R', 'SEN'), dlv('Data management plan', 6, 'UNI', 'DMP')]),
      wp('w2', 'Requirements and co-design', 'CITY', { UNI: 6, RTO: 4, SME: 3, CITY: 12, NGO: 8 }, [
        task('Stakeholder needs analysis', '1-6', 'NGO', ['CITY']),
        task('Co-design workshops', '4-12, 19-21', 'CITY', ['NGO', 'UNI'])
      ], [dlv('Requirements report', 8, 'CITY'), dlv('Co-design outcomes', 21, 'NGO')]),
      wp('w3', 'Technology development', 'RTO', { UNI: 20, RTO: 36, SME: 30 }, [
        task('System architecture', '6-12', 'RTO', ['SME']),
        task('Core components', '10-24', 'SME', ['RTO', 'UNI']),
        task('Integration and testing', '20-30', 'RTO', ['SME'])
      ], [dlv('Architecture specification', 12, 'RTO'), dlv('Prototype v1', 18, 'SME', 'DEM', 'SEN'), dlv('Integrated system', 30, 'RTO', 'DEM')]),
      wp('w4', 'Pilot demonstration and evaluation', 'SME', { UNI: 10, RTO: 6, SME: 14, CITY: 18, NGO: 4 }, [
        task('Pilot preparation', '16-20', 'CITY'),
        task('Pilot operation', '21-33', 'CITY', ['SME', 'NGO']),
        task('Impact assessment', '28-36', 'UNI', ['RTO'])
      ], [dlv('Pilot plan', 20, 'CITY'), dlv('Evaluation report', 36, 'UNI')]),
      wp('w5', 'Dissemination, exploitation and communication', 'NGO', { UNI: 5, RTO: 3, SME: 6, CITY: 3, NGO: 16 }, [
        task('Communication and dissemination', '1-36', 'NGO', ['UNI']),
        task('Exploitation and IPR', '13-36', 'SME', ['RTO'])
      ], [dlv('Dissemination and exploitation plan', 6, 'NGO'), dlv('Project website', 3, 'NGO', 'DEC'), dlv('Final exploitation plan', 36, 'SME', 'R', 'SEN')])
    ];

    const ms = (title, month, wpIds, verification) => ({ uid: CG.uid(), title, month: String(month), wps: wpIds, verification });
    const data = CG.emptyProject();
    Object.assign(data.project, { acronym: 'EXAMPLE', title: 'A fictional demonstration project', callId: 'HORIZON-EXAMPLE', duration: 36, start: '2027-09', periods: '18, 36' });
    data.partners = partners;
    data.wps = wps;
    data.milestones = [
      ms('Requirements agreed', 8, ['w2'], 'D2.1 approved by the General Assembly'),
      ms('First prototype available', 18, ['w3'], 'Prototype passes laboratory tests'),
      ms('Pilot launched', 21, ['w3', 'w4'], 'System running at the pilot site'),
      ms('Final results validated', 36, ['w4', 'w5'], 'Evaluation report submitted')
    ];
    return data;
  };
})(globalThis.CG = globalThis.CG || {});
