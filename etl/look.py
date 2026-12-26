"""Draw a sheet of possessions so a person can check the pipeline by eye."""
import json, sys
import numpy as np, matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
z=np.load(sys.argv[1]); m=json.loads(str(z["meta"])); P=m["plays"]; s=z["starts"]
shots=[i for i,p in enumerate(P) if p["result"]!="turnover"]
print({k:sum(p["result"]==k for p in P) for k in("made","missed","turnover")},"median lead s",np.median([p["release"]/10 for p in P]))
fig,ax=plt.subplots(2,5,figsize=(20,9))
for a,i in zip(ax.flat,shots[::max(1,len(shots)//10)]):
    f=z["frames"][s[i]:s[i+1]]; p=P[i]; r=p["release"]
    for k in range(10):
        a.plot(f[:r+1,k,0],f[:r+1,k,1],c="C0" if k<5 else "C3",lw=1); a.plot(*f[r,k,:2],"o",c="C0" if k<5 else "C3",ms=5)
    a.plot(f[:r+1,10,0],f[:r+1,10,1],"orange",lw=1); a.plot(f[r:p["end"]+1,10,0],f[r:p["end"]+1,10,1],"k--",lw=1); a.plot(5.25,25,"kx")
    a.set(xlim=(0,47),ylim=(0,50),aspect="equal",title=p["text"][:44]); a.title.set_fontsize(8)
plt.tight_layout(); plt.savefig(sys.argv[2],dpi=60)
