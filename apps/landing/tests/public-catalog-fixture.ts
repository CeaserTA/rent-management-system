// Browser-only published catalog fixture, never seeded into the application database.
export const publicCatalog={version:2,currency:'UGX',trialSignup:true,expiryMode:'read_only',plans:[
  {id:'starter',name:'Starter',description:'Fixture trial plan',monthly:null,annually:null,features:[],capabilities:[{key:'buildings',label:'Building and unit records'}],trialMonths:1,ctaLabel:'Try free',published:true},
  {id:'growth',name:'Growth',description:'Fixture future plan',monthly:50000,annually:500000,features:['Fixture feature'],capabilities:[],trialMonths:0,ctaLabel:'Start a Starter trial',published:true},
  {id:'portfolio',name:'Portfolio',description:'Fixture future plan',monthly:100000,annually:1000000,features:[],capabilities:[],trialMonths:0,ctaLabel:'Start a Starter trial',published:true},
]};
