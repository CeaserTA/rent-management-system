// Browser-only published catalog fixture, never seeded into the application database.
export const publicCatalog={version:1,currency:'UGX',freeSignup:true,plans:[
  {id:'starter',name:'Starter',description:'Fixture free plan',monthly:0,annually:0,features:[],published:true},
  {id:'growth',name:'Growth',description:'Fixture future plan',monthly:50000,annually:500000,features:['Fixture feature'],published:true},
  {id:'portfolio',name:'Portfolio',description:'Fixture future plan',monthly:100000,annually:1000000,features:[],published:true},
]};
